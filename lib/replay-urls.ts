/** A camera's list of recorded pieces, as the player (lib/replay-player.ts) and the page that opens it (lib/replay-preload.ts) name it. */
export function playlistUrl(camera: string, epoch: string) {
  return `/api/replay/${encodeURIComponent(camera)}/index.m3u8?e=${encodeURIComponent(epoch)}`;
}
