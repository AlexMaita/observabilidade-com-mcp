FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY api ./api
USER node
CMD ["node", "--import", "./api/telemetria.ts", "api/ligar.ts"]
