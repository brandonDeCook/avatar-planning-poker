// Avatar Planning Poker on Azure, deployed into one resource group:
//   client  Static Web App (Free) serving client/dist
//   server  Linux App Service (Node, WebSockets) running server/ (+ shared/)
//   monitoring  Application Insights on a Log Analytics workspace
//
// The server keeps rooms in memory, so it runs on exactly one instance.
// Deploy with the CD workflow or by hand (docs/deployment.md).

targetScope = 'resourceGroup'

@description('Short name used in every resource name.')
@minLength(3)
@maxLength(20)
param appName string = 'avatar-poker'

@description('Region for the server.')
param location string = resourceGroup().location

@description('Region for the Static Web App, which only runs in a few regions.')
@allowed(['westus2', 'centralus', 'eastus2', 'westeurope', 'eastasia'])
param staticWebAppLocation string = 'centralus'

@description('App Service plan size. B1 is the smallest with Always On, which a game server needs.')
param appServiceSku string = 'B1'

@description('Node version for the server.')
param nodeVersion string = 'NODE|22-lts'

@description('Origins allowed besides the Static Web App, e.g. a custom domain (https://play.example.com).')
param extraClientOrigins array = []

param tags object = {
  app: appName
}

// Globally unique names get a suffix that is stable for this resource group.
var suffix = uniqueString(resourceGroup().id)

module client 'modules/staticWebApp.bicep' = {
  name: 'client'
  params: {
    name: '${appName}-client'
    location: staticWebAppLocation
    tags: tags
  }
}

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    name: appName
    location: location
    tags: tags
  }
}

module server 'modules/appService.bicep' = {
  name: 'server'
  params: {
    planName: '${appName}-plan'
    siteName: '${appName}-server-${suffix}'
    location: location
    sku: appServiceSku
    nodeVersion: nodeVersion
    clientOrigins: concat([client.outputs.url], extraClientOrigins)
    insightsConnectionString: monitoring.outputs.connectionString
    tags: tags
  }
}

output clientUrl string = client.outputs.url
output serverUrl string = server.outputs.url
output staticWebAppName string = client.outputs.name
output webAppName string = server.outputs.name
output insightsName string = monitoring.outputs.name
