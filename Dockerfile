FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN mkdir -p /app/data
ENV NODE_ENV=production
ENV PORT=3090
EXPOSE 3090
CMD ["node", "src/server.mjs"]
