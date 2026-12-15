FROM --platform=$BUILDPLATFORM node:24-alpine AS frontendbuilder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.22.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/ui/package.json packages/ui/
COPY apps/web/package.json apps/web/
RUN pnpm install --filter @van-nav/web... --frozen-lockfile || pnpm install --filter @van-nav/web...
COPY design-systems/ ./design-systems/
COPY packages/contracts/ ./packages/contracts/
COPY packages/ui/ ./packages/ui/
COPY apps/web/ ./apps/web/
COPY internal/release/VERSION ./internal/release/VERSION
RUN mkdir -p /app/public && pnpm --filter @van-nav/web build

FROM --platform=$BUILDPLATFORM golang:1.24-alpine AS binarybuilder
ARG TARGETOS=linux
ARG TARGETARCH=amd64
RUN apk --no-cache --no-progress add git
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN rm -rf /app/public && mkdir -p /app/public
COPY --from=frontendbuilder /app/public/ /app/public/
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -ldflags="-s -w" -o nav .

FROM alpine:latest
ENV TZ="Asia/Shanghai"
RUN apk --no-cache --no-progress add \
    ca-certificates \
    tzdata && \
    cp "/usr/share/zoneinfo/$TZ" /etc/localtime && \
    echo "$TZ" > /etc/timezone
WORKDIR /app
COPY --from=binarybuilder /app/nav /app/nav

VOLUME ["/app/data"]
EXPOSE 6412
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:6412/healthz || exit 1
ENTRYPOINT ["/app/nav"]
