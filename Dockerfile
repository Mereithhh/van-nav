FROM --platform=$BUILDPLATFORM node:22-alpine AS frontendbuilder
WORKDIR /app/ui
RUN npm install -g pnpm@10
COPY ui/package.json ui/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile || pnpm install
COPY ui/ ./
RUN pnpm build

FROM --platform=$BUILDPLATFORM golang:1.24-alpine AS binarybuilder
ARG TARGETOS=linux
ARG TARGETARCH=amd64
RUN apk --no-cache --no-progress add git
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN rm -rf /app/public && mkdir -p /app/public
COPY --from=frontendbuilder /app/ui/build/ /app/public/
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
ENTRYPOINT ["/app/nav"]
