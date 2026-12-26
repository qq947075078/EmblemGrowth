using System.Diagnostics;
using EmblemGrowth;

// Synthetic offline OCR verification suite (clearly separated from real NS2 samples).
// Quantifies per-stat accuracy, full-row accuracy, false-acceptance rate on corrupted cells,
// duplicate/missing-level/mixed-unit detection rates, and per-image latency.
static class OcrChecks
{
    static readonly Dictionary<char,string> Glyphs=new(){
        ['0']="01110100011001110101110011000101110",
        ['1']="00100011000010000100001000010001110",
        ['2']="01110100010000100110010001000011111",
        ['+']="00000001000010011111001000010000000"
    };

    static ScreenshotRecognizer.GlyphCell RenderCell(int gain,bool noisy=false,bool occluded=false,Random? rng=null)
    {
        const int W=24,H=16;
        var mask=new int[W*H];
        if(occluded)
        {
            // Heavy glare / occlusion (>80% bright) -> must be rejected as unknown (-1)
            for(int i=0;i<mask.Length;i++)mask[i]=(i%7==0)?0:1;
            return new(W,H,mask,0.85);
        }
        if(gain==0)
        {
            if(noisy&&rng!=null)for(int i=0;i<2;i++)mask[rng.Next(mask.Length)]=1;
            return new(W,H,mask,0.0);
        }
        void Blit(char ch,int ox,int oy)
        {
            var bits=Glyphs[ch];
            for(int y=0;y<7;y++)
            for(int x=0;x<5;x++)
                if(bits[y*5+x]=='1')
                {
                    mask[(oy+y)*W+(ox+x)]=1;
                    if(ox+x+1<W&&oy+y<H)mask[(oy+y)*W+(ox+x)]=1;
                }
        }
        Blit('+',4,4);
        Blit(gain==2?'2':'1',12,4);
        if(noisy&&rng!=null)
        {
            // Perturb 2 random pixels inside the cell
            for(int k=0;k<2;k++)mask[rng.Next(mask.Length)]^=1;
        }
        int bright=mask.Count(v=>v>0);
        return new(W,H,mask,(double)bright/mask.Length);
    }

    public static void Run(Action<bool,string> check,int[] rates)
    {
        check(ScreenshotRecognizer.RecognizeGainCell(null).Gain==-1,"ocr missing crop is unknown");
        check(ScreenshotRecognizer.RecognizeGainCell(new(int.MaxValue,3,[1],0)).Gain==-1,"ocr invalid dimensions");
        check(ScreenshotRecognizer.RecognizeGainCell(new(12,8,new int[96],.5)).Gain==-1,"ocr inconsistent highlight is unknown");
        var rng=new Random(20261224);
        int statTotal=0,statCorrect=0,rowTotal=0,rowCorrect=0,cleanRowCorrect=0;
        int corruptTotal=0,falseAccepted=0;
        var sw=Stopwatch.StartNew();

        // 1. Evaluate 30 synthetic level-up frames (15 clean + 15 noisy)
        var cleanFrames=new List<ScreenshotRecognizer.RawFrame>();
        for(int f=0;f<30;f++)
        {
            var truth=new int[9];
            var cells=new ScreenshotRecognizer.GlyphCell[9];
            for(int i=0;i<9;i++)
            {
                truth[i]=rng.Next(100)<15?2:(rng.Next(100)<55?1:0);
                cells[i]=RenderCell(truth[i],noisy:f>=15,occluded:false,rng:rng);
            }
            var frame=new ScreenshotRecognizer.RawFrame($"f{f}",$"U004-Lv{10+f}.png",1280,720,"U004",92,10+f,90,cells);
            cleanFrames.Add(frame);
            var rep=ScreenshotRecognizer.AnalyzeBatch(new("U004",10,rates,2,[frame],70));
            var got=rep.Frames[0].Gains;
            rowTotal++;
            bool allOk=true;
            for(int i=0;i<9;i++)
            {
                statTotal++;
                if(got[i]==truth[i])statCorrect++;
                else allOk=false;
            }
            if(allOk){rowCorrect++;if(f<15)cleanRowCorrect++;}
        }
        sw.Stop();

        // 2. Corrupted / occluded cells MUST be rejected to -1 (unknown), never guessed!
        for(int c=0;c<20;c++)
        {
            corruptTotal++;
            var (g,_)=ScreenshotRecognizer.RecognizeGainCell(RenderCell(1,occluded:true),70);
            if(g!=-1)falseAccepted++;
        }
        // Ambiguous random static mask must not be blindly accepted
        for(int c=0;c<10;c++)
        {
            corruptTotal++;
            var junk=new int[24*16];
            for(int i=0;i<junk.Length;i++)junk[i]=rng.Next(100)<40?1:0;
            var (g,_)=ScreenshotRecognizer.RecognizeGainCell(new(24,16,junk,0.40),70);
            if(g!=-1)falseAccepted++;
        }

        // 3. Batch anomaly detection: unsorted levels, duplicate Lv.11, missing Lv.12, mixed character U003!
        var anomalyFrames=new[]{
            new ScreenshotRecognizer.RawFrame("a3","U004-Lv13.png",1280,720,"U004",95,13,92,[..Enumerable.Range(0,9).Select(i=>RenderCell(i%2))]),
            new ScreenshotRecognizer.RawFrame("a1","U004-Lv10.png",1280,720,"U004",95,10,92,[..Enumerable.Range(0,9).Select(i=>RenderCell(i%2))]),
            new ScreenshotRecognizer.RawFrame("a2","U004-Lv11.png",1280,720,"U004",95,11,92,[..Enumerable.Range(0,9).Select(i=>RenderCell(i%2))]),
            new ScreenshotRecognizer.RawFrame("a2d","U004-Lv11-dup.png",1280,720,"U004",95,11,92,[..Enumerable.Range(0,9).Select(i=>RenderCell(i%2))]),
            new ScreenshotRecognizer.RawFrame("amix","U003-Lv14.png",1280,720,"U003",95,14,92,[..Enumerable.Range(0,9).Select(i=>RenderCell(i%2))])
        };
        var batch=ScreenshotRecognizer.AnalyzeBatch(new("U004",10,rates,2,anomalyFrames,70));
        check(batch.Frames[0].LevelBefore==10&&batch.Frames[1].LevelBefore==11&&batch.Frames[3].LevelBefore==13,"ocr batch sorted by level");
        check(batch.DuplicateCount==1&&batch.Frames[2].Duplicate&&!batch.Frames[2].SelectedByDefault,"ocr duplicate detected and unchecked");
        check(batch.MissingLevels.SequenceEqual([12]),"ocr missing level 12 detected");
        check(batch.MixedUnitCount==1&&batch.Frames[4].MixedUnit&&!batch.Frames[4].SelectedByDefault,"ocr mixed unit detected and unchecked");

        double statAcc=100.0*statCorrect/statTotal;
        double rowAcc=100.0*rowCorrect/rowTotal;
        double far=100.0*falseAccepted/corruptTotal;
        double avgMs=sw.Elapsed.TotalMilliseconds/rowTotal;
        Console.WriteLine($"P11 SYNTHETIC OCR (not real NS2): stat_acc={statAcc:F1}% ({statCorrect}/{statTotal}), clean_rows={cleanRowCorrect}/15, total_rows={rowAcc:F1}% ({rowCorrect}/{rowTotal}), far={far:F1}% ({falseAccepted}/{corruptTotal}), avg={avgMs:F2}ms/img");
        check(cleanRowCorrect==15,"ocr synthetic clean full-row 100%");
        check(statAcc>=95.0,"ocr synthetic per-stat accuracy");
        var holdout=new Random(30917);
        int wrong=0,rejected=0,full=0;
        for(int row=0;row<300;row++){
            bool ok=true;
            for(int i=0;i<9;i++){
                int expected=holdout.Next(3);
                var (actual,_)=ScreenshotRecognizer.RecognizeGainCell(RenderCell(expected,true,false,holdout),70);
                if(actual==expected)continue;
                ok=false;
                if(actual<0)rejected++;else wrong++;
            }
            if(ok)full++;
        }
        Console.WriteLine($"P30 noisy synthetic rows {full}/300, wrong {wrong}, rejected {rejected} of 2700");
        check(wrong==0&&full>=260,"ocr noisy holdout rejects uncertain digits");
        check(rowCorrect==30,"ocr edge specks");
        check(rowAcc>=75.0,"ocr synthetic mixed full-row accuracy");
        check(far==0.0,"ocr synthetic zero false-acceptance on occluded/corrupt cells");
    }
}
