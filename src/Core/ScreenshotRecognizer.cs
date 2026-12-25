namespace EmblemGrowth;

// P11: 100% offline screenshot recognition and batch validation engine.
// Operates on downsampled monochrome glyph grids & layout boxes produced locally in WebView
// (or synthetic test images). Never backfills low-confidence cells from RNG predictions.
public static class ScreenshotRecognizer
{
    public const int DefaultConfidenceThreshold=70;

    // Normalized 5x7 glyph templates for digits 0-9 and '+' (including NS2 serifed '1'/'2' variants).
    static readonly (char Glyph,bool[] Bits,double Aspect)[] Templates=BuildTemplates([
        ('0',"01110100011001110101110011000101110"),
        ('1',"00100011000010000100001000010001110"),
        ('1',"00110011100011000110001100011011111"),
        ('1',"01100111000110001100011000110011111"),
        ('1',"11110011100011000110001100011001111"),
        ('2',"01110100010000100110010001000011111"),
        ('2',"01110110110001100110011001100011111"),
        ('3',"11110000010000101110000010000111110"),
        ('4',"00010001100101010010111110001000010"),
        ('5',"11111100001111000001000011000101110"),
        ('6',"01110100001111010001100011000101110"),
        ('7',"11111000010001000100010000100001000"),
        ('8',"01110100011000101110100011000101110"),
        ('9',"01110100011000101111000010000101110"),
        ('+',"00000001000010011111001000010000000")
    ]);

    static (char,bool[],double)[] BuildTemplates((char Glyph,string Rows)[] raw)
    {
        var list=new List<(char,bool[],double)>(raw.Length);
        foreach(var (ch,rows) in raw)
        {
            var m=new int[35];
            for(int i=0;i<35;i++)m[i]=rows[i]=='1'?1:0;
            var (norm,aspect)=NormalizeMask(5,7,m);
            list.Add((ch,norm,aspect));
        }
        return list.ToArray();
    }

    static (bool[] Norm,double Aspect) NormalizeMask(int width,int height,int[] mask)
    {
        int minX=width,minY=height,maxX=-1,maxY=-1;
        for(int y=0;y<height;y++)
        for(int x=0;x<width;x++)
        {
            if(mask[y*width+x]>0)
            {
                if(x<minX)minX=x;if(x>maxX)maxX=x;
                if(y<minY)minY=y;if(y>maxY)maxY=y;
            }
        }
        var norm=new bool[35];
        if(maxX<minX)return (norm,0);
        int bw=maxX-minX+1,bh=maxY-minY+1;
        for(int gy=0;gy<7;gy++)
        for(int gx=0;gx<5;gx++)
        {
            int sx0=minX+(gx*bw)/5,sx1=Math.Max(sx0+1,minX+((gx+1)*bw)/5);
            int sy0=minY+(gy*bh)/7,sy1=Math.Max(sy0+1,minY+((gy+1)*bh)/7);
            int hits=0,total=0;
            for(int y=sy0;y<sy1&&y<height;y++)
            for(int x=sx0;x<sx1&&x<width;x++)
            {
                total++;
                if(mask[y*width+x]>0)hits++;
            }
            norm[gy*5+gx]=total>0&&hits*2>=total;
        }
        return (norm,(double)bw/bh);
    }

    public record GlyphCell(int Width,int Height,int[] Mask,double HighlightRatio,int[]? Box=null);
    public record RawFrame(
        string Id,
        string FileName,
        int ImageWidth,
        int ImageHeight,
        string? UnitHint,
        int UnitConfidence,
        int? LevelBefore,
        int LevelConfidence,
        GlyphCell[]? GainCells,
        int[]? ExplicitGains=null,
        int[]? ExplicitConfidences=null,
        int[]? Panel=null,
        int[]? PanelConfidences=null);

    public record BatchInput(
        string TargetUnitKey,
        int BaseLevel,
        int[] CombinedRates,
        int Floor,
        RawFrame[] Frames,
        int ConfidenceThreshold=DefaultConfidenceThreshold);

    public record RecognizedFrame(
        string Id,
        string FileName,
        int ImageWidth,
        int ImageHeight,
        string? UnitKey,
        int UnitConfidence,
        int? LevelBefore,
        int LevelConfidence,
        int[] Gains,
        int[] GainConfidences,
        int[]? Panel,
        int[]? PanelConfidences,
        string[] Warnings,
        bool Duplicate,
        bool MixedUnit,
        bool HasLowConfidence,
        bool SelectedByDefault);

    public record BatchReport(
        RecognizedFrame[] Frames,
        int[] MissingLevels,
        int DuplicateCount,
        int MixedUnitCount,
        int LowConfidenceCells,
        string[] BatchWarnings);

    public static (char Glyph,int Confidence) MatchGlyph(int width,int height,int[] mask)
    {
        if(width<=0||height<=0||mask.Length<width*height)return ('?',0);
        int active=0;
        for(int i=0;i<width*height;i++)if(mask[i]>0)active++;
        if(active==0)return (' ',98);
        var (norm,aspect)=NormalizeMask(width,height,mask);
        char best='?';
        var bestByGlyph=new Dictionary<char,double>();
        foreach(var (ch,bits,tAspect) in Templates)
        {
            int inter=0,union=0;
            for(int i=0;i<35;i++)
            {
                bool a=norm[i],b=bits[i];
                if(a&&b)inter++;
                if(a||b)union++;
            }
            double iou=union==0?0:(double)inter/union;
            double aspectPenalty=Math.Min(0.25,Math.Abs(aspect-tAspect)*0.25);
            double score=Math.Max(0,iou-aspectPenalty);
            if(!bestByGlyph.TryGetValue(ch,out double prev)||score>prev)bestByGlyph[ch]=score;
        }
        double bestScore=-1,secondScore=-1;
        foreach(var kv in bestByGlyph)
        {
            if(kv.Value>bestScore){secondScore=bestScore;bestScore=kv.Value;best=kv.Key;}
            else if(kv.Value>secondScore){secondScore=kv.Value;}
        }
        double margin=Math.Max(0,bestScore-Math.Max(0,secondScore));
        int conf=(int)Math.Clamp(Math.Round(bestScore*88+margin*30),0,100);
        return (best,conf);
    }

    static int[] Despeckle(int w,int h,int[] src)
    {
        var dst=new int[w*h];
        for(int y=0;y<h;y++)
        for(int x=0;x<w;x++)
        {
            if(src[y*w+x]==0)continue;
            int nb=0;
            for(int dy=-1;dy<=1;dy++)
            for(int dx=-1;dx<=1;dx++)
            {
                if(dx==0&&dy==0)continue;
                int nx=x+dx,ny=y+dy;
                if(nx>=0&&nx<w&&ny>=0&&ny<h&&src[ny*w+nx]>0)nb++;
            }
            if(nb>=1)dst[y*w+x]=1;
        }
        return dst;
    }

    // Recognize a single stat-gain cell: returns (-1=unknown, 0, 1, or 2) and confidence 0..100.
    public static (int Gain,int Confidence) RecognizeGainCell(GlyphCell cell,int threshold=DefaultConfidenceThreshold)
    {
        if(cell==null||cell.Width<=0||cell.Height<=0||cell.Mask==null||cell.Mask.Length<cell.Width*cell.Height)
            return (-1,0);
        int rawActive=0;
        for(int i=0;i<cell.Width*cell.Height;i++)if(cell.Mask[i]>0)rawActive++;
        double rawDensity=(double)rawActive/(cell.Width*cell.Height);
        // Excessive noise / glare / blur covering >72% of box -> unknown (never guess!)
        if(rawDensity>0.72)return (-1,25);
        var clean=Despeckle(cell.Width,cell.Height,cell.Mask);
        int active=0;
        for(int i=0;i<clean.Length;i++)if(clean[i]>0)active++;
        double density=(double)active/clean.Length;
        // Very clean empty cell -> 0 gain
        if(active==0&&cell.HighlightRatio<0.02)return (0,96);
        if(density<0.015&&cell.HighlightRatio<0.03)return (0,90);
        var cleanedCell=cell with {Mask=clean};

        // Segment into horizontal connected columns (e.g. '+' then '1' or '2')
        var spans=new List<(int X0,int X1)>();
        int start=-1;
        for(int x=0;x<cleanedCell.Width;x++)
        {
            bool has=false;
            for(int y=0;y<cleanedCell.Height;y++)if(cleanedCell.Mask[y*cleanedCell.Width+x]>0){has=true;break;}
            if(has&&start<0)start=x;
            else if(!has&&start>=0){spans.Add((start,x-1));start=-1;}
        }
        if(start>=0)spans.Add((start,cleanedCell.Width-1));
        spans=spans.Where(sp=>{
            int cnt=0;
            for(int y=0;y<cleanedCell.Height;y++)
            for(int x=sp.X0;x<=sp.X1;x++)if(cleanedCell.Mask[y*cleanedCell.Width+x]>0)cnt++;
            return cnt>=3;
        }).ToList();
        if(spans.Count==0)return (0,92);

        (int X0,int X1) digitSpan=spans[^1];
        bool hasPlus=false;
        if(spans.Count>=2)
        {
            var prev=ExtractSubmask(cleanedCell,spans[^2].X0,spans[^2].X1);
            var (gPrev,cPrev)=MatchGlyph(prev.W,prev.H,prev.M);
            hasPlus=gPrev=='+'&&cPrev>=50;
        }
        var sub=ExtractSubmask(cleanedCell,digitSpan.X0,digitSpan.X1);
        var (glyph,conf)=MatchGlyph(sub.W,sub.H,sub.M);
        if(hasPlus)conf=Math.Min(100,conf+12);
        if(glyph is '1' or '2' or '0')
        {
            int val=glyph-'0';
            if(val>0&&conf>=threshold)return (val,conf);
            if(val==0&&!hasPlus&&conf>=threshold)return (0,conf);
        }
        // Unclear or low-confidence glyph -> return unknown (-1), NEVER backfill from RNG!
        return (-1,Math.Min(conf,threshold-1));
    }

    static (int W,int H,int[] M) ExtractSubmask(GlyphCell cell,int x0,int x1)
    {
        int w=x1-x0+1,h=cell.Height;
        var m=new int[w*h];
        for(int y=0;y<h;y++)
        for(int x=0;x<w;x++)
            m[y*w+x]=cell.Mask[y*cell.Width+(x0+x)];
        return (w,h,m);
    }

    public static BatchReport AnalyzeBatch(BatchInput input)
    {
        if(input.CombinedRates==null||input.CombinedRates.Length!=9)
            throw new ArgumentException("需要九项合计成长率");
        if(input.Frames==null||input.Frames.Length==0)
            throw new ArgumentException("请至少选择一张截图");
        int threshold=Math.Clamp(input.ConfidenceThreshold,40,95);

        var parsed=new List<RecognizedFrame>(input.Frames.Length);
        foreach(var f in input.Frames)
        {
            int[] gains=new int[9];
            int[] confs=new int[9];
            if(f.ExplicitGains!=null&&f.ExplicitGains.Length==9)
            {
                for(int i=0;i<9;i++)
                {
                    int c=f.ExplicitConfidences!=null&&f.ExplicitConfidences.Length==9?Math.Clamp(f.ExplicitConfidences[i],0,100):100;
                    confs[i]=c;
                    gains[i]=c<threshold?-1:Math.Clamp(f.ExplicitGains[i],-1,2);
                }
            }
            else if(f.GainCells!=null&&f.GainCells.Length==9)
            {
                for(int i=0;i<9;i++)
                {
                    var (g,c)=RecognizeGainCell(f.GainCells[i],threshold);
                    gains[i]=g;confs[i]=c;
                }
            }
            else
            {
                for(int i=0;i<9;i++){gains[i]=-1;confs[i]=0;}
            }

            var warnings=new List<string>();
            bool lowConf=false;
            for(int i=0;i<9;i++)
            {
                if(gains[i]==-1||confs[i]<threshold){lowConf=true;break;}
            }
            if(lowConf)warnings.Add("存在低置信度或未知项，请人工核对");
            // Check impossible gain vs combined growth rate (without double-counting class/mount bonuses)
            for(int i=0;i<9;i++)
            {
                if(gains[i]<0)continue;
                int rate=input.CombinedRates[i],lo=rate/100,hi=(rate+99)/100;
                if(gains[i]<lo||gains[i]>hi)
                    warnings.Add($"第 {i+1} 项识别为 +{gains[i]} 与合计成长率 {rate}% 存在差异，请核对封顶或职业");
            }
            bool mixed=!string.IsNullOrEmpty(f.UnitHint)&&f.UnitConfidence>=threshold&&
                !string.Equals(f.UnitHint,input.TargetUnitKey,StringComparison.OrdinalIgnoreCase);
            if(mixed)warnings.Add($"疑似其他角色（{f.UnitHint}），已默认取消勾选");

            parsed.Add(new(f.Id,f.FileName,f.ImageWidth,f.ImageHeight,
                f.UnitConfidence>=threshold?f.UnitHint:null,f.UnitConfidence,
                f.LevelConfidence>=threshold?f.LevelBefore:null,f.LevelConfidence,
                gains,confs,f.Panel,f.PanelConfidences,
                warnings.ToArray(),false,mixed,lowConf,!mixed));
        }

        // Sort by recognized level ascending (null levels placed at the end preserving input order)
        var ordered=parsed
            .Select((f,idx)=>(Frame:f,Idx:idx))
            .OrderBy(x=>x.Frame.LevelBefore.HasValue?0:1)
            .ThenBy(x=>x.Frame.LevelBefore??int.MaxValue)
            .ThenBy(x=>x.Idx)
            .Select(x=>x.Frame)
            .ToList();

        // Detect duplicates and missing level gaps
        var seenLevels=new HashSet<int>();
        var missingLevels=new List<int>();
        int dupCount=0,mixedCount=0,lowCells=0;
        int? prevLevel=null;

        for(int i=0;i<ordered.Count;i++)
        {
            var f=ordered[i];
            if(f.MixedUnit)mixedCount++;
            lowCells+=f.Gains.Count(g=>g<0);
            bool dup=false;
            var w=new List<string>(f.Warnings);
            if(f.LevelBefore.HasValue)
            {
                int lv=f.LevelBefore.Value;
                if(!seenLevels.Add(lv))
                {
                    dup=true;dupCount++;
                    w.Add($"与同批 Lv.{lv} 重复，已默认取消勾选");
                }
                else
                {
                    if(prevLevel.HasValue&&lv-prevLevel.Value>1)
                    {
                        for(int m=prevLevel.Value+1;m<lv;m++)missingLevels.Add(m);
                        w.Add($"与前一张之间缺少 Lv.{prevLevel.Value+1}{(lv-prevLevel.Value>2?$"–{lv-1}":"")}");
                    }
                    prevLevel=lv;
                }
            }
            ordered[i]=f with {Duplicate=dup,Warnings=w.ToArray(),SelectedByDefault=!f.MixedUnit&&!dup};
        }

        var batchWarnings=new List<string>();
        if(dupCount>0)batchWarnings.Add($"检出 {dupCount} 张重复升级截图");
        if(missingLevels.Count>0)batchWarnings.Add($"疑似缺级：{string.Join("、",missingLevels.Select(x=>"Lv."+x))}");
        if(mixedCount>0)batchWarnings.Add($"检出 {mixedCount} 张疑似其他角色截图");
        if(lowCells>0)batchWarnings.Add($"共 {lowCells} 项为低置信度/未知，请人工确认");

        return new(ordered.ToArray(),missingLevels.ToArray(),dupCount,mixedCount,lowCells,batchWarnings.ToArray());
    }
}
