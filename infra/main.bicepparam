using 'main.bicep'

// Everything else uses the defaults in main.bicep (B1: a poker room is a few
// messages a minute, not a 20 Hz simulation like Nightfall Keep's).
param appName = 'avatar-poker'
param location = 'centralus'
param staticWebAppLocation = 'centralus'
