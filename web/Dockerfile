FROM node:22-alpine AS deps
WORKDIR /web
COPY package*.json ./
RUN npm install
FROM node:22-alpine AS builder
WORKDIR /web
COPY --from=deps /web/node_modules ./node_modules
COPY . .
RUN npm run build
FROM node:22-alpine AS runner
WORKDIR /web
ENV NODE_ENV=production
COPY --from=builder /web/.next ./.next
COPY --from=builder /web/node_modules ./node_modules
COPY --from=builder /web/package.json ./package.json
COPY --from=builder /web/public ./public
EXPOSE 3001
CMD ["npm","start"]
