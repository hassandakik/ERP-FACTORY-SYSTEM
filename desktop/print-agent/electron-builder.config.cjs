module.exports={
  appId:'com.hmdinternationalgroup.printagent',
  productName:'HMD Print Agent',
  directories:{output:'dist-print-agent'},
  files:['print-agent/*.cjs','print-agent/publisher-public.pem','!print-agent/*.test.cjs','!print-agent/sign-release.cjs','!print-agent/electron-builder.config.cjs','!node_modules/**/*'],
  extraMetadata:{main:'print-agent/main.cjs',name:'hmd-print-agent',version:'1.0.0',description:'HMD workstation print agent'},
  win:{target:[{target:'nsis',arch:['x64']}],artifactName:'HMD-Print-Agent-${version}.exe'},
  nsis:{oneClick:true,perMachine:false,runAfterFinish:true,createDesktopShortcut:true,createStartMenuShortcut:true}
};
