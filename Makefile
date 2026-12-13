.PHONY: install build build-web build-ext guard typecheck test test-e2e dev-api dev-web clean

install:
	@pnpm install

guard:
	@pnpm guard

typecheck:
	@pnpm typecheck

build-web:
	@echo "Building @van-nav/web into public/..."
	@find ./public -mindepth 1 ! -name '.gitkeep' -delete 2>/dev/null || mkdir -p ./public
	@pnpm build

build-ext:
	@echo "Building Chrome, Firefox & Safari extensions..."
	@pnpm build:ext

build: build-web
	@echo "Building van-nav single binary..."
	@go build -ldflags="-s -w" -o van-nav .

test:
	@go test -v -race ./...
	@pnpm guard
	@pnpm typecheck
	@pnpm test:unit

test-e2e: build-web build-ext
	@pnpm test:e2e
	@pnpm test:e2e:ui
	@pnpm test:e2e:visual
	@pnpm test:e2e:ext

dev-api:
	@go run .

dev-web:
	@pnpm dev:web

clean:
	@rm -f van-nav nav
	@rm -rf e2e/reports apps/extension/.output apps/extension/.wxt
