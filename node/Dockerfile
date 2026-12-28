FROM node:22-alpine
WORKDIR /app
COPY server.js tische.js push.js index.html package.json ./
COPY app ./app
ENV PORT=8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "server.js"]
