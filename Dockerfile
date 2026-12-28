FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
RUN npm install --omit=dev --ignore-scripts
COPY --chown=node:node crypto.mjs store.mjs server.mjs qr.mjs merkle-view.mjs certificate.mjs attack-lab.mjs monitor-cli.mjs monitor-agent.mjs monitor-service.mjs cloud-state.mjs ./
COPY --chown=node:node public ./public
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV NODE_ENV=production
ENV PORT=3004
ENV BTL_DATA_DIR=/app/data
EXPOSE 3004
CMD ["node","server.mjs"]
