using System.Text.Json;
using EmblemGrowth;

// Line-oriented test adapter. The Node runner supplies SQLite storage and a browser.
// Only the test executable accepts these messages, never the Android build.
static class BrowserBridge
{
    public static void Run()
    {
        Console.InputEncoding=Console.OutputEncoding=new System.Text.UTF8Encoding(false);
        var json=new JsonSerializerOptions(JsonSerializerDefaults.Web);
        while(Console.ReadLine() is {} msg)
        {
            try
            {
                using var doc=JsonDocument.Parse(msg);
                var p=doc.RootElement;
                var op=p.GetProperty("op").GetString();
                object? result=op switch {
                    "boot"=>WorkshopApi.Catalog("MIT"),
                    "setup"=>WorkshopApi.Setup(p),
                    "training"=>WorkshopApi.Training(p),
                    "manual"=>WorkshopApi.Manual(p),
                    "ocrBatch"=>WorkshopApi.OcrBatch(p),
                    "ocrStatus"=>WorkshopApi.OcrStatus(p),
                    "teamOptimize"=>WorkshopApi.TeamOptimize(p),
                    "outfits"=>WorkshopApi.Outfits(p),
                    "goals"=>WorkshopApi.Goals(p),
                    "timeline"=>WorkshopApi.Timeline(p),
                    "syncProgress"=>WorkshopApi.SyncProgress(p),
                    "align" or "plan"=>WorkshopApi.Routes(p),
                    "suggest"=>ObservationGuide.Suggest(p),
                    "diagnose"=>ObservationGuide.Diagnose(WorkshopApi.Input(p),8,null,default),
                    "key"=>WorkshopApi.Input(p).Key,
                    "search"=>WorkshopApi.Input(p).Run(2,p.GetProperty("full").GetBoolean(),
                        k=>p.GetProperty("cache").TryGetProperty(k,out var raw)?raw.Deserialize<Engine.Result>(json):null,
                        (_,_)=>{},null,default),
                    _=>throw new ArgumentException("Unsupported operation")
                };
                Console.WriteLine(JsonSerializer.Serialize(new{result},json));
            }catch(Exception e){Console.WriteLine(JsonSerializer.Serialize(new{error=e.Message}));}
        }
    }
}