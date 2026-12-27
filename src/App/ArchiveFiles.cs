using System.Globalization;
using System.Text;
using Android.App;
using Android.Content;

namespace EmblemGrowth;

internal static class ArchiveFiles
{
    private const int ExportRequestCode = 0x5A01;
    private const int ImportRequestCode = 0x5A02;
    private const int PickImagesRequestCode = 0x5A03;
    private const int MaxBytes = 8 * 1024 * 1024;
    private const int MaxImageBytes = 16 * 1024 * 1024;
    private const int MaxImagesPerBatch = 20;
    private const string JsonMimeType = "application/json";

    private static readonly UTF8Encoding StrictUtf8 =
        new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
    private static readonly object Gate = new();
    private static PendingRequest? pending;
    private static PendingMultiRequest? pendingMulti;

    public static async Task<bool> Export(string content, bool report = false)
    {
        ArgumentNullException.ThrowIfNull(content);
        var bytes = EncodeExport(content);
        var timestamp = DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
        var intent = new Intent(Intent.ActionCreateDocument)
            .AddCategory(Intent.CategoryOpenable)
            .SetType(report ? "text/plain" : JsonMimeType)
            .PutExtra(Intent.ExtraTitle, report ? "纹章助手记录与规划-" + timestamp + ".txt" : "纹章助手存档-" + timestamp + ".json")
            .PutExtra(Intent.ExtraLocalOnly, true);

        var (request, resolver) = StartPicker(ExportRequestCode, intent);
        var uri = await request.Completion.Task.ConfigureAwait(false);
        if (uri is null) return false;

        await Task.Run(() =>
        {
            WriteDocument(resolver, uri, bytes);
            string check;
            try { check = ReadDocument(resolver, uri); }
            catch (Exception ex)
            {
                throw new IOException("已写入，但无法回读核验。请换一个本地位置导出", ex);
            }
            if (!string.Equals(content, check, StringComparison.Ordinal))
                throw new IOException("备份回读内容不一致，请换一个位置重新导出");
        }).ConfigureAwait(false);
        return true;
    }

    public static async Task<string?> Import()
    {
        var intent = new Intent(Intent.ActionOpenDocument)
            .AddCategory(Intent.CategoryOpenable)
            .SetType(JsonMimeType)
            .PutExtra(Intent.ExtraLocalOnly, true);

        var (request, resolver) = StartPicker(ImportRequestCode, intent);
        var uri = await request.Completion.Task.ConfigureAwait(false);
        if (uri is null) return null;

        return await Task.Run(() => ReadDocument(resolver, uri)).ConfigureAwait(false);
    }

    public static async Task<object[]?> PickImages()
    {
        var intent = new Intent(Intent.ActionOpenDocument)
            .AddCategory(Intent.CategoryOpenable)
            .SetType("image/*")
            .PutExtra(Intent.ExtraAllowMultiple, true)
            .PutExtra(Intent.ExtraLocalOnly, true);

        var (request, resolver) = StartMultiPicker(PickImagesRequestCode, intent);
        var uris = await request.Completion.Task.ConfigureAwait(false);
        if (uris is null || uris.Length == 0) return null;

        return await Task.Run(() => ReadImages(resolver, uris)).ConfigureAwait(false);
    }

    public static void OnResult(int requestCode, Result resultCode, Intent? data)
    {
        if (requestCode == PickImagesRequestCode)
        {
            PendingMultiRequest? multi;
            lock (Gate)
            {
                if (pendingMulti is null || pendingMulti.RequestCode != requestCode) return;
                multi = pendingMulti;
                pendingMulti = null;
            }
            if (resultCode != Result.Ok || data is null)
            {
                multi.Completion.TrySetResult(null);
                return;
            }
            var list = new List<Android.Net.Uri>();
            if (data.ClipData is { } clip)
            {
                for (int i = 0; i < clip.ItemCount && list.Count < MaxImagesPerBatch; i++)
                {
                    var u = clip.GetItemAt(i)?.Uri;
                    if (u is not null) list.Add(u);
                }
            }
            else if (data.Data is { } single)
            {
                list.Add(single);
            }
            multi.Completion.TrySetResult(list.ToArray());
            return;
        }
        PendingRequest request;
        lock (Gate)
        {
            if (pending is null || pending.RequestCode != requestCode) return;
            request = pending;
            pending = null;
        }

        if (resultCode != Result.Ok)
        {
            request.Completion.TrySetResult(null);
            return;
        }

        var uri = data?.Data;
        if (uri is null)
        {
            request.Completion.TrySetException(new InvalidOperationException("文件选择器没有返回可用的文件"));
            return;
        }

        request.Completion.TrySetResult(uri);
    }

    private static (PendingRequest Request, ContentResolver Resolver) StartPicker(int requestCode, Intent intent)
    {
        var request = new PendingRequest(requestCode);
        lock (Gate)
        {
            if (pending is not null)
                throw new InvalidOperationException("已有文件选择操作正在进行，请先完成或取消");
            pending = request;
        }

        try
        {
            var activity = Microsoft.Maui.ApplicationModel.Platform.CurrentActivity
                ?? throw new InvalidOperationException("当前没有可用的窗口，无法打开文件选择器");
            var resolver = activity.ContentResolver
                ?? throw new InvalidOperationException("无法访问本机文件");
            activity.StartActivityForResult(intent, requestCode);
            return (request, resolver);
        }
        catch
        {
            lock (Gate)
            {
                if (ReferenceEquals(pending, request)) pending = null;
            }
            request.Completion.TrySetCanceled();
            throw;
        }
    }

    private static byte[] EncodeExport(string json)
    {
        if (json.Length > MaxBytes)
            throw new ArgumentException("导出的存档超过 8 MiB 上限", nameof(json));

        byte[] bytes;
        try
        {
            bytes = StrictUtf8.GetBytes(json);
        }
        catch (EncoderFallbackException ex)
        {
            throw new ArgumentException("导出内容包含无法编码的字符", nameof(json), ex);
        }

        if (bytes.Length > MaxBytes)
            throw new ArgumentException("导出的存档超过 8 MiB 上限", nameof(json));
        return bytes;
    }

    private static void WriteDocument(ContentResolver resolver, Android.Net.Uri uri, byte[] bytes)
    {
        try
        {
            using var output = resolver.OpenOutputStream(uri, "wt")
                ?? throw new IOException("无法打开导出文件");
            output.Write(bytes, 0, bytes.Length);
            output.Flush();
        }
        catch (IOException ex)
        {
            throw new IOException("导出失败：无法写入所选文件", ex);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or Java.Lang.Exception)
        {
            throw new IOException("导出失败：无法写入所选文件", ex);
        }
    }

    private static string ReadDocument(ContentResolver resolver, Android.Net.Uri uri)
    {
        try
        {
            using var input = resolver.OpenInputStream(uri)
                ?? throw new IOException("无法打开导入文件");
            using var memory = new MemoryStream();
            var buffer = new byte[81920];
            var total = 0;
            while (true)
            {
                var read = input.Read(buffer, 0, buffer.Length);
                if (read <= 0) break;
                total += read;
                if (total > MaxBytes)
                    throw new InvalidDataException("导入文件超过 8 MiB 上限");
                memory.Write(buffer, 0, read);
            }

            var bytes = memory.ToArray();
            var offset = bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF ? 3 : 0;
            try
            {
                return StrictUtf8.GetString(bytes, offset, bytes.Length - offset);
            }
            catch (DecoderFallbackException ex)
            {
                throw new InvalidDataException("导入文件不是有效的 UTF-8 文本", ex);
            }
        }
        catch (InvalidDataException)
        {
            throw;
        }
        catch (IOException ex)
        {
            throw new IOException("导入失败：无法读取所选文件", ex);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or Java.Lang.Exception)
        {
            throw new IOException("导入失败：无法读取所选文件", ex);
        }
    }

    private sealed class PendingRequest
    {
        public PendingRequest(int requestCode) => RequestCode = requestCode;

        public int RequestCode { get; }

        public TaskCompletionSource<Android.Net.Uri?> Completion { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private static (PendingMultiRequest Request, ContentResolver Resolver) StartMultiPicker(int requestCode, Intent intent)
    {
        var request = new PendingMultiRequest(requestCode);
        lock (Gate)
        {
            if (pending is not null || pendingMulti is not null)
                throw new InvalidOperationException("已有文件选择操作正在进行，请先完成或取消");
            pendingMulti = request;
        }
        try
        {
            var activity = Microsoft.Maui.ApplicationModel.Platform.CurrentActivity
                ?? throw new InvalidOperationException("当前没有可用的窗口，无法打开图片选择器");
            var resolver = activity.ContentResolver
                ?? throw new InvalidOperationException("无法访问本机图片");
            activity.StartActivityForResult(intent, requestCode);
            return (request, resolver);
        }
        catch
        {
            lock (Gate) { if (ReferenceEquals(pendingMulti, request)) pendingMulti = null; }
            request.Completion.TrySetCanceled();
            throw;
        }
    }

    private static object[] ReadImages(ContentResolver resolver, Android.Net.Uri[] uris)
    {
        var results = new List<object>();
        for (int idx = 0; idx < uris.Length && idx < MaxImagesPerBatch; idx++)
        {
            var uri = uris[idx];
            var mime = resolver.GetType(uri) ?? "image/png";
            using var input = resolver.OpenInputStream(uri) ?? throw new IOException("无法读取所选截图");
            using var memory = new MemoryStream();
            var buffer = new byte[81920];
            int total = 0;
            while (true)
            {
                int read = input.Read(buffer, 0, buffer.Length);
                if (read <= 0) break;
                total += read;
                if (total > MaxImageBytes) throw new InvalidDataException("单张截图超过 16 MiB 上限");
                memory.Write(buffer, 0, read);
            }
            var b64 = Convert.ToBase64String(memory.ToArray());
            results.Add(new { name = uri.LastPathSegment ?? $"screenshot-{idx + 1}.png", mime, dataUrl = $"data:{mime};base64,{b64}" });
        }
        return results.ToArray();
    }

    private sealed class PendingMultiRequest
    {
        public PendingMultiRequest(int requestCode) => RequestCode = requestCode;
        public int RequestCode { get; }
        public TaskCompletionSource<Android.Net.Uri[]?> Completion { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}
