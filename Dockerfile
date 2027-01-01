FROM node:26-alpine AS base

RUN apk add --no-cache openssl

WORKDIR /app

# Install dependencies first for layer caching
COPY package.json package-lock.json* ./
RUN npm ci

# Copy Prisma schema and generate client
COPY prisma ./prisma/
COPY prisma.config.ts ./
RUN npx prisma generate

# Copy source code
COPY . .

# Build TypeScript
RUN NODE_OPTIONS=--max-old-space-size=1024 npm run build

# Target: AWS Lambda Container Image (build with: docker build --target lambda .)
# Built on AWS's own Node image, which already holds the Lambda runtime client
# and the local emulator, so nothing has to be compiled for Alpine.
FROM public.ecr.aws/lambda/nodejs:24 AS lambda
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma/
COPY prisma.config.ts ./
RUN npx prisma generate
COPY . .
RUN NODE_OPTIONS=--max-old-space-size=1024 npm run build && npm prune --omit=dev
# Lambda turns off require() of ES modules, which Node 24 allows and pdfkit needs.
ENV NODE_OPTIONS=--experimental-require-module
ENV NODE_ENV=production
ENV RUNTIME_MODE=lambda
ENV ENABLE_BACKGROUND_JOBS=false
CMD ["dist/lambda.handler"]

# Default target (last stage): Single-server / Docker container mode
FROM base AS server
ENV RUNTIME_MODE=server
EXPOSE 8000
CMD ["npm", "start"]
