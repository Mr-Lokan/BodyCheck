FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm@11.25.0 && pnpm install --prod --frozen-lockfile --ignore-scripts
COPY --chown=node:node build.mjs server.mjs index.html report-xlsx.js engine.js start.mjs shared-archive.mjs postgres.mjs migrate.mjs ./
RUN mkdir -p dist/server && chown -R node:node dist
USER node
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node","start.mjs"]
