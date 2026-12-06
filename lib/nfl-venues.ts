type Coordinates = [latitude: number, longitude: number]
type Venue = [coordinates: Coordinates, timeZone: string, roof?: 'indoor' | 'retractable']

const east = 'America/New_York'
const central = 'America/Chicago'
const west = 'America/Los_Angeles'

// ESPN scoreboard venue IDs. Coordinates identify the grounds, including neutral sites.
export const nflVenues: Record<string, Venue> = {
  '11930': [[48.2188, 11.6247], 'Europe/Berlin'],
  '11931': [[-22.9121, -43.2302], 'America/Sao_Paulo'],
  '11938': [[42.7719, -78.7920], east],
  '1353': [[40.4531, -3.6883], 'Europe/Madrid', 'retractable'],
  '1781': [[48.9245, 2.3602], 'Europe/Paris'],
  '2455': [[51.5560, -0.2796], 'Europe/London'],
  '3493': [[29.9511, -90.0812], central, 'indoor'],
  '3622': [[39.0489, -94.4839], central],
  '3628': [[35.2258, -80.8528], east],
  '3673': [[47.5952, -122.3316], west],
  '3679': [[41.5061, -81.6995], east],
  '3687': [[32.7473, -97.0945], central, 'retractable'],
  '3712': [[30.3239, -81.6373], east],
  '3719': [[38.9077, -76.8645], east],
  '3727': [[42.3400, -83.0456], east, 'indoor'],
  '3738': [[42.0909, -71.2643], east],
  '3752': [[40.4468, -80.0158], east],
  '3798': [[44.5013, -88.0622], central],
  '3806': [[39.9008, -75.1674], east],
  '3810': [[36.1665, -86.7713], central],
  '3812': [[39.7601, -86.1639], 'America/Indiana/Indianapolis', 'retractable'],
  '3814': [[39.2780, -76.6227], east],
  '3839': [[40.8135, -74.0745], east],
  '3874': [[39.0954, -84.5160], east],
  '3886': [[27.9759, -82.5033], east],
  '3891': [[29.6847, -95.4107], central, 'retractable'],
  '3933': [[41.8623, -87.6167], central],
  '3937': [[39.7439, -105.0201], 'America/Denver'],
  '3948': [[25.9580, -80.2389], east],
  '3970': [[33.5276, -112.2626], 'America/Phoenix', 'retractable'],
  '4738': [[37.4031, -121.9695], west],
  '5239': [[44.9737, -93.2576], central, 'indoor'],
  '5348': [[33.7554, -84.4010], east, 'retractable'],
  '5534': [[51.6043, -0.0664], 'Europe/London'],
  '6501': [[36.0908, -115.1830], west, 'indoor'],
  '7065': [[33.9535, -118.3392], west, 'indoor'],
  '8219': [[19.3029, -99.1505], 'America/Mexico_City'],
  '9119': [[-37.8200, 144.9834], 'Australia/Melbourne'],
}
