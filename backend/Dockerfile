FROM node:22-alpine

WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com
COPY package*.json ./
RUN npm install --registry=${NPM_REGISTRY}

COPY . .

EXPOSE 3001

CMD ["npm", "run", "start:dev"]
