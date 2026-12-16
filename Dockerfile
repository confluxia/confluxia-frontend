FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/ .yarn/
RUN node .yarn/releases/yarn-4.19.0.cjs install --immutable
COPY . .
ARG VITE_BITTENSOR_CHAIN_ID=945
ARG VITE_BITTENSOR_NETUID=727
ENV VITE_BITTENSOR_TESTNET_RPC_URL=/rpc \
    VITE_BITTENSOR_CHAIN_ID=$VITE_BITTENSOR_CHAIN_ID \
    VITE_BITTENSOR_NETUID=$VITE_BITTENSOR_NETUID
RUN node .yarn/releases/yarn-4.19.0.cjs build

FROM nginx:stable-alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
