using FEFWRNGSolver.Domain;

namespace EmblemGrowth;

// Stored class indices and animal IDs are unchanged. Localize only at the UI boundary.
public static class JobDisplay
{
    static readonly Dictionary<string,string> Icons=ReadIcons();
    static Dictionary<string,string> ReadIcons()
    {
        using var file=typeof(JobDisplay).Assembly.GetManifestResourceStream("ClassIcons.json")!;
        using var doc=System.Text.Json.JsonDocument.Parse(file);
        return doc.RootElement.EnumerateArray().ToDictionary(
            item=>item.GetProperty("code").GetString()!,item=>item.GetProperty("file").GetString()!);
    }
    public static string? Icon(string id)=>Icons.GetValueOrDefault(id);

    public static string Tier(ClassGrowthData job) => job.Id=="JID_無職" ? "初始" : job.Tier switch
    {
        ClassTier.Beginner => "低阶",
        ClassTier.Intermediate => "中阶",
        ClassTier.Advanced => "高阶",
        ClassTier.Master => "最高阶",
        ClassTier.Divine => "神将",
        _ => "其他"
    };

    public static string Name(string id) => id switch
    {
        "JID_無職" => "平民／贵族",
        "JID_闘士" => "斗士",
        "JID_猟兵" => "猎兵",
        "JID_兵士" => "士兵",
        "JID_飛駝兵" => "飞鸵兵",
        "JID_呪い師" => "诅咒师",
        "JID_剣士" => "剑客",
        "JID_ブリガンド" => "土匪",
        "JID_セスタス" => "斗拳手",
        "JID_アーチャー" => "弓箭手",
        "JID_ローグ" => "恶棍",
        "JID_重装歩兵" => "重装步兵",
        "JID_軽騎兵" => "轻骑兵",
        "JID_戦車兵" => "战车兵",
        "JID_騎甲駝兵" => "骑甲鸵兵",
        "JID_天翼兵" => "天翼兵",
        "JID_シャーマン" => "萨满巫师",
        "JID_プリースト" => "牧师",
        "JID_シドー" => "侍道",
        "JID_ウォーリアー" => "勇士",
        "JID_鍛冶師" => "锻造师",
        "JID_スナイパー" => "狙击手",
        "JID_フォレストナイト" => "森林骑士",
        "JID_レンジャー" => "游侠",
        "JID_ガーディアン" => "卫士",
        "JID_ヘヴィアーマー" => "巨型重甲兵",
        "JID_バーディンガー" => "荣光骑士",
        "JID_カタフラクト" => "铁甲骑兵",
        "JID_戦象兵" => "战象兵",
        "JID_カラドリオス" => "神鸵兵",
        "JID_ドラグーン" => "驭龙兵",
        "JID_ウァテス" => "先知",
        "JID_ビショップ" => "主教",
        "JID_トルバドール" => "游唱诗人",
        "JID_踊り子" => "舞者",
        "JID_ソードマスター" => "刀剑将领",
        "JID_ハイエピタフ" => "高阶墓志铭",
        "JID_バトルマスター" => "战斗将领",
        "JID_バトルモンク" => "武僧",
        "JID_マスターアーチ" => "宗师射手",
        "JID_ボウナイト" => "弓骑士",
        "JID_シャドーシーカー" => "探影者",
        "JID_ホーリーランサー" => "圣枪师",
        "JID_フォートレス" => "要塞",
        "JID_オリハルディア" => "奥利哈铁骑",
        "JID_グレートナイト" => "英勇骑士",
        "JID_聖天翼兵" => "圣天翼兵",
        "JID_ドラゴンマスター" => "飞龙将领",
        "JID_ドルイド" => "德鲁伊",
        "JID_ワイズマン" => "贤士",
        "JID_ヴァルキュリウム" => "瓦尔基里姆",
        "JID_ザ・ブレイド" => "刃辉神将",
        "JID_ジ・アプサラス" => "神乐神将",
        "JID_ジ・エターナル" => "永霸神将",
        "JID_ザ・ゴッドハンド" => "破拳神将",
        "JID_ザ・カラミティ" => "绝祸神将",
        "JID_ザ・トライデント" => "岚枪神将",
        "JID_ザ・キャバリアー" => "烈骏神将",
        "JID_ジ・アヴァタール" => "圣转神将",
        _ => "未知职业"
    };

    public static string Mount(string id) => id switch
    {
        "野生の馬" => "野生马",
        "モノケロース" => "莫诺凯洛斯",
        "汗血馬" => "汗血马",
        "RID_ロシナン" => "罗西南",
        "黒馬" => "黑马",
        "ロシナンの兄弟" => "罗西南的兄弟",
        "野生のオルニウス" => "野生欧鲁尼乌斯",
        "白羽のオルニウス" => "白羽欧鲁尼乌斯",
        "メガニウス" => "美加尼乌斯",
        "赤羽のメガニウス" => "红羽美加尼乌斯",
        "マジニウス" => "玛吉尼乌斯",
        "黒羽のマジニウス" => "黑羽玛吉尼乌斯",
        "ファルコン" => "圣飞马",
        "RID_ブーケパラス" => "布克发拉斯",
        "野生のペガサス" => "野生飞马",
        "ダークペガサス" => "暗飞马",
        "レッドファルコン" => "红圣飞马",
        "ブーケパラスの子" => "布克发拉斯的孩子",
        "野生のバウ" => "野生巴乌",
        "レッドバウ" => "红巴乌",
        "ブラックバウ" => "黑巴乌",
        "サラミス戦象" => "萨拉弥斯战象",
        _ => "未知坐骑"
    };

    public static string Category(AnimalType? type) => type switch
    {
        AnimalType.Horse => "马",
        AnimalType.Ornius => "飞鸵",
        AnimalType.Pegasus => "天马",
        AnimalType.Bau => "飞龙",
        AnimalType.Elephant => "战象",
        _ => ""
    };
}
