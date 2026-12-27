using Android.App;
using Android.Content.PM;
using Android.Runtime;
using Android.Database.Sqlite;
using Android.Webkit;
using System.Text.Json;
using Microsoft.Maui.Controls;
using FEFWRNGSolver.Domain;
using WebView=Microsoft.Maui.Controls.WebView;

namespace EmblemGrowth;

[Activity(Theme="@style/Maui.MainTheme.NoActionBar",MainLauncher=true,WindowSoftInputMode=Android.Views.SoftInput.AdjustResize,Exported=true,
    ConfigurationChanges=ConfigChanges.ScreenSize|ConfigChanges.Orientation|ConfigChanges.UiMode|
        ConfigChanges.ScreenLayout|ConfigChanges.SmallestScreenSize|ConfigChanges.Density)]
public class MainActivity:MauiAppCompatActivity
{
    protected override void OnActivityResult(int requestCode,Result resultCode,Android.Content.Intent? data)
    {
        base.OnActivityResult(requestCode,resultCode,data);
        ArchiveFiles.OnResult(requestCode,resultCode,data);
    }
}

[Application]
public class MainApplication(IntPtr handle,JniHandleOwnership ownership):MauiApplication(handle,ownership)
{
    protected override MauiApp CreateMauiApp()=>MauiApp.CreateBuilder().UseMauiApp<Workshop>().Build();
}

public class Workshop:Microsoft.Maui.Controls.Application
{
    protected override Microsoft.Maui.Controls.Window CreateWindow(IActivationState? state)
    {
        var page=new Dashboard();
        var window=new Microsoft.Maui.Controls.Window(page);
        window.Stopped+=(_,_)=>page.Pause();
        return window;
    }
}

public class Dashboard:ContentPage
{
    readonly WebView browser=new();
    bool photoViewerOpen;

    protected override bool OnBackButtonPressed()
    {
        if (!photoViewerOpen) return base.OnBackButtonPressed();
        photoViewerOpen=false;
        _=browser.EvaluateJavaScriptAsync("document.getElementById('ocrViewer')?.close()");
        return true;
    }
    readonly SQLiteDatabase db;
    readonly ArchiveStore archives;
    ArchiveFiles.PickedPhotos? pickedPhotos;
    CancellationTokenSource? active;
    readonly HashSet<CancellationTokenSource> planning=new();
    void CancelPlans(){foreach(var job in planning.ToArray())job.Cancel();}
#if EG_AI
    readonly AiPlanner ai=new();
    CancellationTokenSource? aiPreview;
#endif
    public void Pause(){
        active?.Cancel();CancelPlans();
#if EG_AI
        ai.Cancel();
#endif
    }
    static readonly JsonSerializerOptions Json=new(JsonSerializerDefaults.Web);
    static string Read(string file)
    {
        using var reader=new StreamReader(typeof(Dashboard).Assembly.GetManifestResourceStream(file)!);
        return reader.ReadToEnd();
    }
    public Dashboard()
    {
        SafeAreaEdges=SafeAreaEdges.All;
        BackgroundColor=Color.FromArgb("#132F35");
        db=SQLiteDatabase.OpenOrCreateDatabase(Path.Combine(FileSystem.AppDataDirectory,"growth.db"),null)!;
        db.ExecSQL("CREATE TABLE IF NOT EXISTS saves (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
        db.ExecSQL("CREATE TABLE IF NOT EXISTS cursors(query TEXT UNIQUE NOT NULL,value TEXT NOT NULL)");
        archives=new ArchiveStore(db);
        browser.Navigating+=(_,e)=>{if(!e.Url.StartsWith("data:",StringComparison.OrdinalIgnoreCase) && !e.Url.StartsWith("about:",StringComparison.OrdinalIgnoreCase) && !e.Url.StartsWith("file:///android_asset/",StringComparison.OrdinalIgnoreCase))e.Cancel=true;};
        browser.HandlerChanged+=(_,_)=>{
            if(browser.Handler?.PlatformView is Android.Webkit.WebView v)
            {
                v.Settings.JavaScriptEnabled=true;
                v.AddJavascriptInterface(new LocalBridge(this),"eg");
                v.Settings.AllowFileAccess=false;
                v.Settings.AllowContentAccess=false;
                v.Settings.BlockNetworkLoads=true;
                var html=Read("app.html").Replace("/* dashboard.css */",Read("dashboard.css"));
                foreach(var module in new[]{"limits.js","job-picker.js","bridge.js","archive.js","teams.js","roster.js","guide.js","profiles.js","planner.js","goals.js","outfits.js","atlas.js","timeline.js","training.js","manual.js","ocr.js","allocate.js","observe.js","workshop.js","plan-export.js","ai-local.js","ai-planner.js","dashboard.js"})
                    html=html.Replace($"<script src=\"{module}\"></script>","<script>"+Read(module)+"</script>");
                browser.Source=new HtmlWebViewSource{BaseUrl="file:///android_asset/",Html=html};
            }
        };
        Content=browser;
        Unloaded+=(_,_)=>Pause();

    }

    Engine.Result? LoadCursor(string key)
    {
        using var row=db.RawQuery("SELECT value FROM cursors WHERE query=?",new[]{key});
        if(row==null || !row.MoveToFirst())return null;
        try{return JsonSerializer.Deserialize<Engine.Result>(row.GetString(0)!);}
        catch(JsonException){return null;}
    }
    void SaveCursor(string key,Engine.Result state)
    {
        using var k=new Java.Lang.String(key);
        using var v=new Java.Lang.String(JsonSerializer.Serialize(state));
        db.ExecSQL("INSERT OR REPLACE INTO cursors(query,value) VALUES(?,?)",new Java.Lang.Object[]{k,v});
        db.ExecSQL("DELETE FROM cursors WHERE rowid NOT IN (SELECT rowid FROM cursors ORDER BY rowid DESC LIMIT 12)");
    }
    Task<string> Emit(string fn,object? data)=>browser.EvaluateJavaScriptAsync("window."+fn+"("+JsonSerializer.Serialize(data,Json)+")");
    sealed class LocalBridge(Dashboard page):Java.Lang.Object
    {
        [JavascriptInterface, Java.Interop.Export("photoViewer")]
        public void PhotoViewer(bool open)=>MainThread.BeginInvokeOnMainThread(()=>page.photoViewerOpen=open);
        [JavascriptInterface, Java.Interop.Export("post")]
        public void Post(string payload)=>MainThread.BeginInvokeOnMainThread(()=>page.OnRequest(payload));
    }
    async void OnRequest(string payload)
    {
        int id=0;
        try
        {
            using var doc=JsonDocument.Parse(payload);
            var p=doc.RootElement;
            id=p.GetProperty("id").GetInt32();
            var op=p.GetProperty("op").GetString();
            await Task.Yield();
            object? result=null;
            switch(op)
            {
#if EG_AI
                case "aiStatus":case "aiConfigure":case "aiClear":case "aiTest":case "aiAsk":case "aiStop":
                    if(op=="aiStop")aiPreview?.Cancel();
                    result=await ai.HandleAsync(op!,p);
                    break;
#endif
                case "boot":
                    result=new{catalog=WorkshopApi.Catalog(Read("LICENSE")),archive=await Task.Run(archives.Read),settings=new{
                        #if EG_AI
                        aiAvailable=true,
#endif
                        theme=Preferences.Default.Get("theme","system"),
                        awake=Preferences.Default.Get("awake",false),
                        haptic=Preferences.Default.Get("haptic",false),
                        vectorAvatar=Preferences.Default.Get("vectorAvatar",false),
                        cores=Math.Max(1,Environment.ProcessorCount)
                    }};
                    break;
                case "settings":
                    var theme=p.GetProperty("theme").GetString();
                    if(theme is not ("light" or "dark" or "system"))throw new ArgumentException("主题无效");
                    Preferences.Default.Set("theme",theme);
                    Preferences.Default.Set("awake",p.GetProperty("awake").GetBoolean());
                    Preferences.Default.Set("haptic",p.GetProperty("haptic").GetBoolean());
                    if(p.TryGetProperty("vectorAvatar",out var va)&&va.ValueKind is JsonValueKind.True or JsonValueKind.False)
                        Preferences.Default.Set("vectorAvatar",va.GetBoolean());
                    break;
                case "screen":
                    if(browser.Handler?.PlatformView is Android.Webkit.WebView screen)
                        screen.KeepScreenOn=p.GetProperty("active").GetBoolean() && Preferences.Default.Get("awake",false);
                    break;
                case "pulse":
                    if(Preferences.Default.Get("haptic",false) && browser.Handler?.PlatformView is Android.Webkit.WebView view)
                        result=view.PerformHapticFeedback(Android.Views.FeedbackConstants.VirtualKey);
                    break;
                case "save":
                    await Task.Run(()=>archives.Write(p.GetProperty("archive").GetRawText(),p.GetProperty("reason").GetString()??"进度更新"));
                    break;
                case "history":result=await Task.Run(archives.List);break;
                case "snapshot":result=await Task.Run(()=>archives.Get(p.GetProperty("snapshot").GetInt64()));break;
                case "export":result=await ArchiveFiles.Export(p.GetProperty("archive").GetRawText());break;
                case "exportText":result=await ArchiveFiles.Export(p.GetProperty("text").GetString()!,true);break;
                case "import":result=await ArchiveFiles.Import();break;
                case "pickImages":
                    pickedPhotos=await ArchiveFiles.PickImages(p.GetProperty("single").GetBoolean(),p.GetProperty("files").GetBoolean());
                    result=pickedPhotos is null?null:new {pickedPhotos.Ticket,pickedPhotos.Items};
                    break;
                case "readPickedImage":
                    var batch=pickedPhotos;
                    if(batch is null||batch.Ticket!=p.GetProperty("ticket").GetString())
                        throw new InvalidOperationException("选图已结束，请重新选择截图");
                    int photoIndex=p.GetProperty("index").GetInt32();
                    result=await Task.Run(()=>batch.Read(photoIndex));
                    break;
                case "releaseImages":
                    if(pickedPhotos?.Ticket==p.GetProperty("ticket").GetString())pickedPhotos=null;
                    break;
                case "manual":
                    result=await Task.Run(()=>WorkshopApi.Manual(p));
                    break;
                case "outfits":
                    result=await Task.Run(()=>WorkshopApi.Outfits(p));
                    break;
                case "goals":
                    result=await Task.Run(()=>WorkshopApi.Goals(p));
                    break;
                case "syncProgress":
                    result=await Task.Run(()=>WorkshopApi.SyncProgress(p));
                    break;
                case "ocrBatch":result=await Task.Run(()=>WorkshopApi.OcrBatch(p));break;
                case "ocrStatus":result=await Task.Run(()=>WorkshopApi.OcrStatus(p));break;
                case "suggest":result=ObservationGuide.Suggest(p);break;
                case "diagnose":
                    if(active!=null)throw new InvalidOperationException("已有计算正在运行");
                    using(var job=new CancellationTokenSource()){
                        var obs=WorkshopApi.Input(p);
                        int reqDiag=p.GetProperty("threads").GetInt32();
                        int count=reqDiag<=0?Math.Max(1,Environment.ProcessorCount):Math.Clamp(reqDiag,1,Math.Max(1,Environment.ProcessorCount));
                        var clock=System.Diagnostics.Stopwatch.StartNew();
                        active=job;
                        try{
                            result=await Task.Run(()=>ObservationGuide.Diagnose(obs,count,(n,end)=>{
                                if(clock.ElapsedMilliseconds<250)return;
                                clock.Restart();
                                MainThread.BeginInvokeOnMainThread(()=>{if(active==job)_=Emit("progress",n*100.0/end);});
                            },job.Token));
                        }finally{active=null;}
                    }
                    break;
                case "setup":result=WorkshopApi.Setup(p);break;
                case "checkpoint":
                    var cached=LoadCursor(WorkshopApi.Input(p).Key);
                    result=Observations.Valid(cached)?cached:null;
                    break;
                case "cancel":active?.Cancel();CancelPlans();break;
                case "search":
                    if(active!=null)throw new InvalidOperationException("已有搜索正在运行");
                    var query=WorkshopApi.Input(p);
                    bool full=p.GetProperty("full").GetBoolean();
                    int reqSearch=p.GetProperty("threads").GetInt32();
                    int threads=reqSearch<=0?Math.Max(1,Environment.ProcessorCount):Math.Clamp(reqSearch,1,Math.Max(1,Environment.ProcessorCount));
                    long blockSize=full?(1L<<24):Observations.QuickEnd;
                    using(var job=new CancellationTokenSource()){
                        active=job;
                        var watch=System.Diagnostics.Stopwatch.StartNew();
                        try{
                            result=await Task.Run(()=>query.Run(threads,full,LoadCursor,SaveCursor,(n,end)=>{
                                if(watch.ElapsedMilliseconds<200)return;
                                watch.Restart();
                                MainThread.BeginInvokeOnMainThread(()=>{if(active==job)_=Emit("progress",n*100.0/end);});
                            },job.Token,blockSize));
                        }finally{active=null;}
                    }
                    break;
                case "teamOptimize":
                case "training":
                case "timeline":
                case "align":
                case "plan":
                    using(var planJob=new CancellationTokenSource()){
                    planning.Add(planJob);
#if EG_AI
                    if(p.TryGetProperty("aiPreview",out var mark)&&mark.ValueKind==JsonValueKind.True)aiPreview=planJob;
#endif
                    var planToken=planJob.Token;
                    try{
                    result=op switch {
                        "teamOptimize"=>await Task.Run(()=>WorkshopApi.TeamOptimize(p,planToken),planToken),
                        "training"=>await Task.Run(()=>WorkshopApi.Training(p,planToken),planToken),
                        "timeline"=>await Task.Run(()=>WorkshopApi.Timeline(p,planToken),planToken),
                        _=>await Task.Run(()=>WorkshopApi.Routes(p,planToken),planToken)
                    };
                    }finally{
#if EG_AI
                        if(aiPreview==planJob)aiPreview=null;
#endif
                        planning.Remove(planJob);
                    }
                    }
                    break;
                default:throw new InvalidOperationException("不支持的操作");
            }
            await Emit("receive",new{id,result});
        }
        catch(Exception ex){await Emit("receive",new{id,error=ex is OperationCanceledException?"搜索已取消":ex.Message});}
    }
}


