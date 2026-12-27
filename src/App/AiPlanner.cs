using System.Text.Json;
using Microsoft.Maui.Storage;

namespace EmblemGrowth;

internal sealed class AiPlanner
{
    const string Slot="eg.ai.connection.v1";
    const string DefaultEndpoint="https://opencode.ai/inference/go/openai/v1/chat/completions";
    const string DefaultModel="deepseek-v4.1-flash";
    sealed record Connection(string Endpoint,string Model,string Key);
    Connection? current;
    bool loaded,remember,busy;
    CancellationTokenSource? active;

    internal void Cancel()=>active?.Cancel();

    object Status()=>new {
        endpoint=current?.Endpoint??DefaultEndpoint,model=current?.Model??DefaultModel,
        enabled=current!=null,remember
    };

    async Task LoadAsync()
    {
        if(loaded)return;
        try{
            var raw=await SecureStorage.Default.GetAsync(Slot);
            if(!string.IsNullOrEmpty(raw)){
                using var data=JsonDocument.Parse(raw);
                var c=data.RootElement;
                current=Validate(PlannerChatClient.NormalizeEndpoint(c.GetProperty("Endpoint").GetString()!),
                    PlannerChatClient.CheckModel(c.GetProperty("Model").GetString()!),c.GetProperty("Key").GetString());
                remember=true;
            }
            loaded=true;
        }catch{throw new InvalidOperationException("无法读取已记住的密钥，请先清除 AI 配置。");}
    }

    static async Task RemoveSavedAsync()
    {
        try{
            if(!SecureStorage.Default.Remove(Slot)&&await SecureStorage.Default.GetAsync(Slot)!=null)
                throw new InvalidOperationException();
        }catch{throw new InvalidOperationException("未能清除本机密钥，请重试。");}
    }

    static Connection Validate(string endpoint,string model,string? key)
    {
        if(string.IsNullOrEmpty(key)||key.Length>8192||key.Any(c=>c is < '!' or > '~'))
            throw new InvalidOperationException("请检查 API 密钥格式，不能包含空格或换行。");
        if(key.Length>=8&&(endpoint.Contains(key,StringComparison.Ordinal)||model.Contains(key,StringComparison.Ordinal)))
            throw new InvalidOperationException("请将密钥单独填在 API 密钥栏。");
        return new Connection(endpoint,model,key);
    }

    async Task ConfigureAsync(JsonElement input)
    {
        string endpoint=PlannerChatClient.NormalizeEndpoint(input.GetProperty("endpoint").GetString()!);
        string model=PlannerChatClient.CheckModel(input.GetProperty("model").GetString()!);
        string key=input.GetProperty("apiKey").GetString()!.Trim();
        bool save=input.GetProperty("remember").GetBoolean();
        if(key.Length==0){
            if(current==null||!string.Equals(current.Endpoint,endpoint,StringComparison.Ordinal))
                throw new InvalidOperationException("首次使用或更换接口时，请重新输入对应的 API 密钥。");
            key=current.Key;
        }
        var next=Validate(endpoint,model,key);
        if(save){
            try{await SecureStorage.Default.SetAsync(Slot,JsonSerializer.Serialize(next));}
            catch{throw new InvalidOperationException("无法加密保存密钥，请关闭记住密钥后重试。");}
        }else if(remember)await RemoveSavedAsync();
        current=next;
        remember=save;
    }

    // All bridge calls enter on the UI thread. Do not let another tab swap a
    // connection or start a second charge while the first request is pending.
    internal async Task<object> HandleAsync(string op,JsonElement request)
    {
        if(op=="aiStop"){Cancel();return true;}
        if(busy)throw new InvalidOperationException("已有 AI 操作正在进行。");
        busy=true;
        try{
            if(op=="aiClear"){
                await RemoveSavedAsync();
                current=null;remember=false;loaded=true;
                return Status();
            }
            await LoadAsync();
            if(op=="aiStatus")return Status();
            if(op=="aiConfigure"){await ConfigureAsync(request);return Status();}
            if(op is not ("aiAsk" or "aiTest")||current==null)
                throw new InvalidOperationException("请先设置 AI 服务。");
            var c=current;
            bool test=op=="aiTest";
            var payload=test?AiSkills.Probe:AiSkills.MakeUser(request.GetProperty("turn"));
            if(c.Key.Length>=8&&payload.Contains(c.Key,StringComparison.Ordinal))
                throw new InvalidOperationException("请勿在培养要求中填写 API 密钥。");
            var session=test?null:request.GetProperty("session").GetString();
            using var job=new CancellationTokenSource();
            active=job;
            var response=await PlannerChatClient.CompleteAsync(c.Endpoint,c.Model,c.Key,AiSkills.SystemPrompt,payload,job.Token,session);
            job.Token.ThrowIfCancellationRequested();
            if(c.Key.Length>=8&&response.Contains(c.Key,StringComparison.Ordinal))
                throw new InvalidOperationException("已拦截含有敏感内容的回复。");
            var decoded=AiSkills.Decode(response,test?26:request.GetProperty("turn").GetProperty("level").GetInt32());
            if(c.Key.Length>=8&&JsonSerializer.Serialize(decoded,new JsonSerializerOptions{Encoder=System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping}).Contains(c.Key,StringComparison.Ordinal))
                throw new InvalidOperationException("回复含有敏感内容，已拦截。");
            if(test){
                var result=JsonSerializer.SerializeToElement(decoded);
                if(!result.TryGetProperty("intent",out var intent)||intent.GetProperty("targetLevel").GetInt32()!=35)
                    throw new InvalidOperationException("已连接，但模型未正确解析测试目标，请核对模型。");
                return true;
            }
            return decoded;
        }
        catch(OperationCanceledException){throw;}
        catch(InvalidOperationException){throw;}
        catch(Exception){throw new InvalidOperationException("AI 请求未完成，请重新检查配置。");}
        finally{active=null;busy=false;}
    }
}
