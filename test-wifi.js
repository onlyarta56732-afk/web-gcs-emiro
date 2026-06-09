const wifi = require('node-wifi');
const os = require('os');
wifi.init({ iface: null });
wifi.getCurrentConnections().then(console.log).catch(console.error);
console.log(os.networkInterfaces());
