FROM node:26-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY data ./data
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "src/server.ts"]
