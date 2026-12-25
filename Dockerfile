# Next.js standalone image for the VPS. Built by infra/docker-compose.yml.
FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# (the repair of React that Next.js 16.2 needs: HANDOVER "The page that never came")
COPY patches ./patches
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22-alpine AS run
# ffmpeg makes the replay's keyframe thumbnails (lib/thumbs.ts: only the keyframes are decoded, one thread, lowest
# priority; THUMBS=request in .env makes them only when asked, THUMBS=0 not at all). Alpine's ffmpeg decodes H.264
# and H.265 itself; the options used need ffmpeg 5.1 or newer (-fps_mode).
RUN apk add --no-cache ffmpeg
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/config ./config
RUN mkdir -p /app/clips
EXPOSE 3000
CMD ["node", "server.js"]
