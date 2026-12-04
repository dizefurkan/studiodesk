FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY index.mjs ./
ENV DATA_DIR=/data NODE_ENV=production
VOLUME ["/data"]
CMD ["node", "index.mjs"]
