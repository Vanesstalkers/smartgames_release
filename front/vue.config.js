const { defineConfig } = require('@vue/cli-service');
const path = require('path');

const resolve = (dir) => path.join(__dirname, dir);

module.exports = defineConfig({
  publicPath: process.env.NODE_ENV === 'development' ? '/' : '/release/',
  transpileDependencies: true,
  configureWebpack: (config) => {
    config.resolve.alias['~'] = resolve('./../application');
    config.module = config.module || {};
    config.module.rules = config.module.rules || [];
    config.module.rules.push({
      test: /\.(glb|gltf)$/i,
      type: 'asset/resource',
      generator: {
        filename: 'models/[name].[hash:8][ext]',
      },
    });
  },
});
