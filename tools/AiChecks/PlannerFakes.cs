// These stand-ins only compile in AiChecks. The linked app files are unchanged.
namespace Microsoft.Maui.Storage
{
    internal sealed class SecureStorage
    {
        internal static SecureStorage Default { get; } = new();
        internal readonly Dictionary<string, string> Records = new();
        internal bool ReadError, WriteError, RemoveError, RefuseRemove;

        internal Task<string?> GetAsync(string key) => ReadError
            ? throw new IOException("private-storage-detail") : Task.FromResult(Records.GetValueOrDefault(key));

        internal Task SetAsync(string key, string value)
        {
            if (WriteError) throw new IOException("private-storage-detail");
            Records[key] = value;
            return Task.CompletedTask;
        }

        internal bool Remove(string key)
        {
            if (RemoveError) throw new IOException("private-storage-detail");
            return !RefuseRemove && Records.Remove(key);
        }
    }
}

namespace EmblemGrowth
{
    // Intercept the native client's default handler too, including aiTest and aiAsk.
    internal sealed class HttpClientHandler : System.Net.Http.HttpClientHandler
    {
        internal static int Calls { get; private set; }
        internal static Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> Respond =
            (_, _) => throw new HttpRequestException("private-network-detail");

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Calls++;
            return Respond(request, token);
        }
    }
}
