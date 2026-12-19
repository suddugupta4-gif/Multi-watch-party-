import { getKickSlugCandidates, parseKickUsername } from './streamParser';

export interface KickChannelResolution {
  slug: string;
  found: boolean;
  correctedFrom?: string;
}

const resolutionCache = new Map<string, KickChannelResolution>();

export function getCachedKickResolution(rawChannel: string): KickChannelResolution | null {
  const key = parseKickUsername(rawChannel);
  if (!key) return null;
  return resolutionCache.get(key) ?? null;
}

/**
 * Resolves a Kick handle to the exact URL slug expected by player.kick.com.
 * - Checks the exact handle first (so distinct channels like `ice_poseidon` and `ice-poseidon` stay separate).
 * - Only on an explicit HTTP 404 from Kick's public API does it try the `_` <-> `-` alternate slug.
 * - On network/CORS/rate-limit errors, gracefully assumes `found: true` so valid embeds are never blocked.
 */
export async function resolveKickChannelSlug(
  rawChannel: string,
  signal?: AbortSignal
): Promise<KickChannelResolution> {
  const normalized = parseKickUsername(rawChannel);
  if (!normalized) {
    return { slug: rawChannel.trim().toLowerCase(), found: false };
  }

  const cached = resolutionCache.get(normalized);
  if (cached) return cached;

  const candidates = getKickSlugCandidates(normalized);
  let sawExplicit404 = false;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const res = await fetch(
        `https://kick.com/api/v2/channels/${encodeURIComponent(candidate)}/info`,
        { signal }
      );

      if (res.ok) {
        let slug = candidate;
        try {
          const data = (await res.json()) as { slug?: unknown };
          if (typeof data?.slug === 'string' && data.slug.trim()) {
            slug = parseKickUsername(data.slug) ?? candidate;
          }
        } catch {
          // Keep candidate slug if JSON parsing fails
        }
        const resolved: KickChannelResolution = {
          slug,
          found: true,
          correctedFrom: i > 0 ? normalized : undefined,
        };
        resolutionCache.set(normalized, resolved);
        if (slug !== normalized) {
          resolutionCache.set(slug, { slug, found: true });
        }
        return resolved;
      }

      if (res.status === 404) {
        sawExplicit404 = true;
        continue;
      }

      // Non-404 status (e.g. 403/429/5xx): don't block the player embed
      return { slug: normalized, found: true };
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return { slug: normalized, found: true };
      }
      // Network/CORS error: don't block the player embed
      return { slug: normalized, found: true };
    }
  }

  const notFoundResult: KickChannelResolution = {
    slug: normalized,
    found: !sawExplicit404,
  };
  if (sawExplicit404) {
    resolutionCache.set(normalized, notFoundResult);
  }
  return notFoundResult;
}
