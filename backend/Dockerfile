FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY backend/MediSlot.Api/MediSlot.Api.csproj MediSlot.Api/
RUN dotnet restore MediSlot.Api/MediSlot.Api.csproj
COPY backend/MediSlot.Api/ MediSlot.Api/
RUN dotnet publish MediSlot.Api/MediSlot.Api.csproj -c Release -o /app --no-restore
FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /app .
COPY data /data
ENV ASPNETCORE_HTTP_PORTS=8080
ENV DataPath=/data
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet","MediSlot.Api.dll"]
