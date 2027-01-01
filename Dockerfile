# Serves the website in website/. The plugin and the app do not use this file.
FROM node:22-alpine
WORKDIR /app
COPY website/ .
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.js"]
