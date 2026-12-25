/**
 * Can this Node end by itself? Before 24.16 (and in every 22) its network code asks Windows for its version with a
 * record whose size was never filled in. What happens to lie there can make Windows write past the end of the record,
 * and then Node ends at once, without a word: exit code 0xC0000409 (-1073740791, in Git Bash 127). It can happen at any
 * connection the program opens, and the more memory it uses the likelier it is. Measured 2026-12-23 on Windows 11 with
 * this site: on Node 24.15 it ended in 58 of 80 starts within 2,000 connections to the media server, on 24.19 in none
 * of 40.
 * (libuv src/win/tcp.c, dwOSVersionInfoSize; HANDOVER "On a court's own computer")
 */
export function canFall({ version, platform }: { version: string; platform: string }): boolean {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
  return platform === "win32" && (major < 24 || (major === 24 && minor < 16));
}
