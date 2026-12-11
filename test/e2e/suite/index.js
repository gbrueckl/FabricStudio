// Entry point called by VS Code inside the extension host (see runTests.js -> extensionTestsPath)
const fs = require('fs');
const path = require('path');
const Mocha = require('mocha');

exports.run = function () {
	const mocha = new Mocha({
		ui: 'bdd',
		color: true,
		// Fabric API calls (e.g. creating items) can take a while
		timeout: 5 * 60 * 1000
	});

	fs.readdirSync(__dirname)
		.filter(file => file.endsWith('.test.js'))
		.sort()
		.forEach(file => mocha.addFile(path.join(__dirname, file)));

	return new Promise((resolve, reject) => {
		mocha.run(failures => failures > 0 ? reject(new Error(`${failures} test(s) failed.`)) : resolve());
	});
};
