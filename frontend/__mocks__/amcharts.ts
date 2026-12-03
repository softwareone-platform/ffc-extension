// amCharts ships ESM only, which the CJS jest runtime cannot load. `jest.config.js` maps every
// `@amcharts/amcharts5` import here; specs mock the chart wrappers that would call into it.
module.exports = {};
