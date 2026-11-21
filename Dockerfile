# Built in one CI job on the staging server: the Angular build runs here,
# inside the image build, so dist/ never goes to GitLab and back as an artifact.

# ---- build ----
FROM node:20-alpine AS build
WORKDIR /src

# Dependencies first, so this layer is reused while package*.json is unchanged.
# npm's download cache is a BuildKit cache on the server, kept between builds,
# so packages are downloaded once rather than on every build. `npm ci` installs
# exactly what package-lock.json says; --force as before.
#
# The lock file must satisfy the npm 10 in node:20, which is stricter than npm
# 11: after changing dependencies, check with `npx npm@10 ci --dry-run --force`,
# or regenerate with `npx npm@10 install --package-lock-only --force`.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --force --prefer-offline --no-audit --no-fund

COPY . .
RUN npm run build:prod && ls -la dist/remis-frontend/browser/

# ---- run ----
FROM nginx:alpine

COPY --from=build /src/dist/remis-frontend/browser/ /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
