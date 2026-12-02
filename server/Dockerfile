# Build stage
FROM golang:1.24-alpine AS builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-w -s" -o /app/server ./cmd/main.go

FROM alpine:3.20

WORKDIR /app

RUN apk --no-cache add ca-certificates wget && \
    adduser -D -H -u 10001 app

COPY --from=builder /app/server .

USER app

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8000/health || exit 1

CMD ["./server"]
