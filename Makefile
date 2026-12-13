.PHONY: build build-ui test run run-ui run-api clean

build-ui:
	@echo "Building frontend..."
	@cd ./ui && pnpm install && pnpm build
	@rm -rf ./public/* && mkdir -p ./public && cp -r ./ui/build/* ./public/

build: build-ui
	@echo "Building binary..."
	@go build -ldflags="-s -w" -o van-nav .

test:
	@go test -v -race ./...
	@cd ./ui && pnpm typecheck

run-ui:
	@cd ./ui && pnpm dev

run-api:
	@go run .

run:
	@go run . &
	@cd ./ui && pnpm dev

clean:
	@echo "Cleaning..."
	@rm -f van-nav nav
