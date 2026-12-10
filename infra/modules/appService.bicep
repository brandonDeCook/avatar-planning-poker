// The poker server: Node on a Linux App Service plan, WebSockets on.
// One instance only: rooms live in memory.
// The deployed zip holds server/ and shared/ side by side (server imports
// ../shared), so the start command runs server/index.js from the zip root.

param planName string
param siteName string
param location string
param sku string
param nodeVersion string
@description('Browser origins the server accepts (CLIENT_ORIGINS).')
param clientOrigins array
@description('Application Insights, for the server's errors and players online.')
param insightsConnectionString string
param tags object

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: planName
  location: location
  tags: tags
  kind: 'linux'
  sku: {
    name: sku
    capacity: 1
  }
  properties: {
    reserved: true // Linux
  }
}

resource site 'Microsoft.Web/sites@2023-12-01' = {
  name: siteName
  location: location
  tags: tags
  kind: 'app,linux'
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: nodeVersion
      appCommandLine: 'node server/index.js'
      webSocketsEnabled: true
      alwaysOn: true // rooms live in memory: an unloaded server loses them
      healthCheckPath: '/health'
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      appSettings: [
        {
          name: 'CLIENT_ORIGINS'
          value: join(clientOrigins, ',')
        }
        {
          name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
          value: insightsConnectionString
        }
        {
          // CD ships node_modules in the zip; don't run npm install on the server.
          name: 'SCM_DO_BUILD_DURING_DEPLOYMENT'
          value: 'false'
        }
      ]
    }
  }
}

output name string = site.name
output url string = 'https://${site.properties.defaultHostName}'
