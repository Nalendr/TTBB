FROM node:22-alpine

WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmmirror.com
COPY package*.json ./
RUN npm install --registry=${NPM_REGISTRY}

COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]
