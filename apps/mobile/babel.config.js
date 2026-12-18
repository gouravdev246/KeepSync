module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    require.resolve('@babel/plugin-transform-export-namespace-from', {
      paths: [require.resolve('@babel/preset-env', { paths: [__dirname] })],
    }),
  ],
};
