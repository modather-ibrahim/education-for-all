# One image for every role (api, worker, web assets, installer). Profiles differ only by command and env.
# Base: Playwright's Ubuntu image, so Chromium and its system libraries match the `playwright` npm version.
FROM mcr.microsoft.com/playwright:v1.65.2-noble AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN npm install -g pnpm@10.34.9
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo run build --filter=@pc/api... --filter=@pc/worker... --filter=@pc/web \
 && pnpm install --frozen-lockfile --prod --offline

FROM mcr.microsoft.com/playwright:v1.65.2-noble
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/ms-playwright PC_WEB_DIST=/app/apps/web/dist
WORKDIR /app
COPY --from=build --chown=pwuser:pwuser /repo /app
RUN mkdir -p /data && chown pwuser:pwuser /data
USER pwuser
EXPOSE 3000
# Default role: API. Compose overrides the command for the worker and the installer.
CMD ["node", "apps/api/dist/main.js"]
