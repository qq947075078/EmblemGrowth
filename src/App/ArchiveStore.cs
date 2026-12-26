using System.Globalization;
using Android.Database.Sqlite;

namespace EmblemGrowth;

internal sealed class ArchiveStore
{
    private const string CreateHistorySql =
        "CREATE TABLE IF NOT EXISTS save_history (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "\"when\" TEXT NOT NULL, " +
        "reason TEXT NOT NULL, " +
        "data TEXT NOT NULL)";

    private const string ReadCurrentSql = "SELECT data FROM saves WHERE id=1";
    private const string InsertHistorySql = "INSERT INTO save_history(\"when\",reason,data) SELECT ?,?,data FROM saves WHERE id=1";
    private const string ReplaceCurrentSql = "INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)";
    private const string PruneHistorySql =
        "DELETE FROM save_history WHERE id NOT IN " +
        "(SELECT id FROM save_history ORDER BY id DESC LIMIT 20)";
    private const string ListHistorySql = "SELECT id, \"when\", reason FROM save_history ORDER BY id DESC";
    private const string ReadHistorySql = "SELECT data FROM save_history WHERE id=?";

    private readonly SQLiteDatabase db;
    private readonly object gate = new();

    public ArchiveStore(SQLiteDatabase db)
    {
        this.db = db ?? throw new ArgumentNullException(nameof(db));
        // Crash/power-loss resilience: enforce WAL + FULL synchronous writes on Android SQLite.
        using (var c1 = db.RawQuery("PRAGMA journal_mode=WAL", null)) { c1?.MoveToFirst(); }
        using (var c2 = db.RawQuery("PRAGMA synchronous=FULL", null)) { c2?.MoveToFirst(); }
        db.ExecSQL(CreateHistorySql);
    }

    public string? Read()
    {
        lock (gate)
        {
            return ReadCurrent();
        }
    }

    public void Write(string json, string reason)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(reason);

        lock (gate)
        {
            db.BeginTransaction();
            try
            {
                // Compare and snapshot in SQLite. Never copy the old JSON through a
                // CursorWindow or round-trip it through managed memory during a write.
                using var same = db.CompileStatement("SELECT EXISTS(SELECT 1 FROM saves WHERE id=1 AND data=?)")!;
                same.BindString(1,json);
                if (same.SimpleQueryForLong() != 0)
                {
                    db.SetTransactionSuccessful();
                    return;
                }

                var when = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
                using var whenArg = new Java.Lang.String(when);
                using var reasonArg = new Java.Lang.String(reason);
                db.ExecSQL(InsertHistorySql, new Java.Lang.Object[] { whenArg, reasonArg });

                using (var jsonArg = new Java.Lang.String(json))
                {
                    db.ExecSQL(ReplaceCurrentSql, new Java.Lang.Object[] { jsonArg });
                }

                db.ExecSQL(PruneHistorySql);
                db.SetTransactionSuccessful();
            }
            finally
            {
                db.EndTransaction();
            }
        }
    }

    public object[] List()
    {
        lock (gate)
        {
            var items = new System.Collections.Generic.List<object>();
            using var rows = db.RawQuery(ListHistorySql, null);
            if (rows is null) return items.ToArray();

            while (rows.MoveToNext())
            {
                items.Add(new
                {
                    id = rows.GetLong(0),
                    when = rows.IsNull(1) ? string.Empty : rows.GetString(1) ?? string.Empty,
                    reason = rows.IsNull(2) ? string.Empty : rows.GetString(2) ?? string.Empty
                });
            }

            return items.ToArray();
        }
    }

    public string Get(long id)
    {
        lock (gate)
        {
            using var query = db.CompileStatement(ReadHistorySql)!;
            query.BindLong(1, id);
            try { return query.SimpleQueryForString() ?? string.Empty; }
            catch (SQLiteDoneException) { throw new KeyNotFoundException("存档快照不存在或已被清理"); }
        }
    }

    // Avoid the device-dependent CursorWindow row size limit for large JSON archives.
    private string? ReadCurrent()
    {
        using var query = db.CompileStatement(ReadCurrentSql)!;
        try { return query.SimpleQueryForString(); }
        catch (SQLiteDoneException) { return null; }
    }
}
