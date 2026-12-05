const BYTE_ORDER_MARK = 0xfeff;

/** Major and minor `runtime` of an app.json. Undefined when it is missing or not readable. */
export function parseRuntime(appJson: string): number | undefined {
  const start = appJson.charCodeAt(0) === BYTE_ORDER_MARK ? 1 : 0;
  try {
    const manifest: unknown = JSON.parse(appJson.slice(start));
    if (typeof manifest !== 'object' || manifest === null || !('runtime' in manifest)) {
      return undefined;
    }
    const runtime = Number.parseFloat(String(manifest.runtime));
    return Number.isNaN(runtime) ? undefined : runtime;
  } catch {
    return undefined;
  }
}
