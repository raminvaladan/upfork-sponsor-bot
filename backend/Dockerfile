# The Sponsor Bot host: one image, started with --role api or --role worker (see deploy/docker-compose.yml).
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Directory.Build.props Directory.Packages.props SponsorBot.slnx ./
COPY src/SponsorBot.Core/SponsorBot.Core.csproj src/SponsorBot.Core/
COPY src/SponsorBot.Data/SponsorBot.Data.csproj src/SponsorBot.Data/
COPY src/SponsorBot.Host/SponsorBot.Host.csproj src/SponsorBot.Host/
COPY src/SponsorBot.Telegram/SponsorBot.Telegram.csproj src/SponsorBot.Telegram/
COPY src/SponsorBot.Tron/SponsorBot.Tron.csproj src/SponsorBot.Tron/
RUN dotnet restore src/SponsorBot.Host/SponsorBot.Host.csproj
COPY src/ src/
RUN dotnet publish src/SponsorBot.Host/SponsorBot.Host.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DataProtection__KeysPath=/data/keys \
    Http__TrustProxy=true
# /data holds the Data Protection key ring, which encrypts bot tokens: api and worker must share it.
RUN mkdir -p /data/keys && chown -R $APP_UID /data
COPY --from=build /app .
USER $APP_UID
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["dotnet", "SponsorBot.Host.dll"]
