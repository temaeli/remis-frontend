# Built in one CI job on the staging server: the Angular build runs here,
# inside the image build, so dist/ never goes to GitLab and back as an artifact.

# ---- build ----
FROM node:20-alpine AS build
WORKDIR /src

# Dependencies first, so this layer is reused while package*.json is unchanged.
# npm's download cache is a BuildKit cache on the server, kept between builds,
# so packages are downloaded once rather than on every build.
#
# `npm install --force`, as the pipeline always used, not `npm ci`: the npm 10
# in node:20 finds package-lock.json out of sync with package.json (chokidar
# 4.0.3 and readdirp 4.1.2 missing) and `npm ci` refuses to install. Switch to
# `npm ci` once the lock file is regenerated with npm 10.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm install --force --prefer-offline --no-audit --no-fund

COPY . .
RUN npm run build:prod && ls -la dist/remis-frontend/browser/

# ---- run ----
FROM nginx:alpine

COPY --from=build /src/dist/remis-frontend/browser/ /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
