FROM node:24-bookworm-slim
WORKDIR /srv/mirro
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.15.0
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
COPY src src
COPY scripts scripts
COPY public public
COPY drizzle drizzle
COPY vercel.json ./
RUN npm --prefix apps/web run build
USER node
CMD ["node","apps/api/server.mjs"]
