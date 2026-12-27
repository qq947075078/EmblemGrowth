using System.Globalization;
using System.Text;
using Android.App;
using Android.Content;
using AndroidX.Activity.Result;
using AndroidX.Activity.Result.Contract;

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

    public static async Task<PickedPhotos?> PickImages(bool single, bool files)
    {
        var (request, resolver) = StartPhotoPicker(single, files);
        var uris = await request.Completion.Task.ConfigureAwait(false);
        if (uris is null || uris.Length == 0) return null;
        return await Task.Run(() => new PickedPhotos(resolver, uris)).ConfigureAwait(false);
    }

    private static void LaunchPhotos(Activity activity, bool single, bool files)
    {
        if (!files)
        {
            // AndroidX also recognises backported and OEM photo pickers.
            using var builder = new PickVisualMediaRequest.Builder();
            builder.SetMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.Instance);
            if (!single) builder.SetOrderedSelection(true);
            using var request = builder.Build();
            using var gallery = single
                ? new ActivityResultContracts.PickVisualMedia().CreateIntent(activity, request)
                : new ActivityResultContracts.PickMultipleVisualMedia(MaxImagesPerBatch).CreateIntent(activity, request);
            if (gallery.Action != Intent.ActionOpenDocument && TryLaunch(gallery)) return;

            // Older devices may have a gallery even when AndroidX only offers DocumentsUI.
            using var legacy = new Intent(Intent.ActionPick).SetType("image/*")
                .PutExtra(Intent.ExtraAllowMultiple, !single);
            if (TryLaunch(legacy)) return;
        }

        using var documents = new Intent(Intent.ActionOpenDocument)
            .AddCategory(Intent.CategoryOpenable)
            .SetType("image/*")
            .PutExtra(Intent.ExtraAllowMultiple, !single)
            .PutExtra(Intent.ExtraLocalOnly, true);
        if (!TryLaunch(documents)) throw new InvalidOperationException("没有可用的相册或文件选择器");

        // Only launch failures fall through. Back/cancel completes the original request.
        bool TryLaunch(Intent intent)
        {
            try { activity.StartActivityForResult(intent, PickImagesRequestCode); return true; }
            catch (Exception ex) when (ex is ActivityNotFoundException or Java.Lang.SecurityException) { return false; }
        }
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
            if (data.ClipData is { ItemCount: > 0 } clip)
            {
                if (clip.ItemCount > multi.Maximum)
                {
                    multi.Completion.TrySetException(new InvalidDataException($"本次最多选择 {multi.Maximum} 张截图，请重新选择"));
                    return;
                }
                for (int i = 0; i < clip.ItemCount; i++)
                {
                    var itemUri = clip.GetItemAt(i)?.Uri;
                    if (itemUri is not null) list.Add(itemUri);
                }
            }
            else if (data.Data is { } single) list.Add(single);
            if (list.Count == 0 || list.Any(uri => uri.Scheme != "content"))
            {
                multi.Completion.TrySetException(new InvalidDataException("相册未返回可读取的图片，请从文件选择"));
                return;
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
            if (pending is not null || pendingMulti is not null)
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

    private static (PendingMultiRequest Request, ContentResolver Resolver) StartPhotoPicker(bool single, bool files)
    {
        var request = new PendingMultiRequest(single ? 1 : MaxImagesPerBatch);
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
            LaunchPhotos(activity, single, files);
            return (request, resolver);
        }
        catch
        {
            lock (Gate) { if (ReferenceEquals(pendingMulti, request)) pendingMulti = null; }
            request.Completion.TrySetCanceled();
            throw;
        }
    }

    // Keep only transient URI grants on the native side. Send one original at a time to WebView.
    internal sealed class PickedPhotos(ContentResolver resolver, Android.Net.Uri[] uris)
    {
        public string Ticket { get; } = Guid.NewGuid().ToString("N");
        public object[] Items { get; } = uris.Select((uri, index) => (object)new
        {
            index, name = DisplayName(resolver, uri, index)
        }).ToArray();

        private static string DisplayName(ContentResolver resolver, Android.Net.Uri uri, int index)
        {
            try
            {
                using var cursor = resolver.Query(uri, ["_display_name"], null, null, null);
                if (cursor?.MoveToFirst() == true && cursor.ColumnCount > 0 &&
                    cursor.GetString(0) is { Length: > 0 and <= 255 } name) return name;
            }
            catch (Exception ex) when (ex is Java.Lang.Exception or UnauthorizedAccessException) { }
            return $"截图 {index + 1}";
        }

        public string Read(int index)
        {
            if ((uint)index >= uris.Length) throw new InvalidDataException("截图编号无效");
            var uri = uris[index];
            var mime = resolver.GetType(uri)?.ToLowerInvariant();
            if (mime is not ("image/png" or "image/jpeg" or "image/webp" or "image/gif" or "image/avif"))
                mime = "image/png"; // WebView sniffs raster formats, never pass provider-supplied markup.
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
            if (total == 0) throw new InvalidDataException("所选截图为空，请重新选择");
            return $"data:{mime};base64," + Convert.ToBase64String(memory.GetBuffer(), 0, total);
        }
    }

    private sealed class PendingMultiRequest(int maximum)
    {
        public int RequestCode => PickImagesRequestCode;
        public int Maximum => maximum;
        public TaskCompletionSource<Android.Net.Uri[]?> Completion { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}
