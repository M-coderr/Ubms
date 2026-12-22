@echo off
REM Builds the two Android apps into the apk\ folder:
REM   apk\uBMS-<version>.apk        everyone's app (screens follow the person's role)
REM   apk\uBMS-Face-<version>.apk   gate tablet: face punch IN/OUT, face registration for HR
REM Needs (one time): Microsoft OpenJDK 21 and the Android SDK (see README, "Android apps").
REM The first build makes the signing key in android\keystore\. BACK IT UP:
REM without it, new versions cannot be installed over the old apps.
setlocal EnableDelayedExpansion
cd /d "%~dp0"

if not defined JAVA_HOME (
  for /d %%J in ("C:\Program Files\Microsoft\jdk-21*") do set "JAVA_HOME=%%~fJ"
)
if not exist "%JAVA_HOME%\bin\java.exe" (
  echo Java 21 was not found. Install it with:  winget install Microsoft.OpenJDK.21
  pause
  exit /b 1
)
set "SDK=%ANDROID_HOME%"
if not defined SDK set "SDK=%LOCALAPPDATA%\Android\Sdk"
if not exist "%SDK%\platforms\android-35" (
  echo The Android SDK ^(platform android-35^) was not found in %SDK%.
  echo See README, "Android apps", for the one-time setup.
  pause
  exit /b 1
)
set "SDKESC=%SDK:\=\\%"
> android\local.properties echo sdk.dir=%SDKESC%

REM --- signing key (made once, kept out of git) ---------------------------------
if not exist android\keystore.properties (
  echo Making the app signing key ^(one time^)...
  if not exist android\keystore mkdir android\keystore
  for /f "delims=" %%P in ('powershell -NoProfile -Command "[guid]::NewGuid().ToString('N')"') do set "PW=%%P"
  "%JAVA_HOME%\bin\keytool.exe" -genkeypair -keystore android\keystore\ubms-release.jks -alias ubms -keyalg RSA -keysize 3072 -validity 36500 -storepass !PW! -keypass !PW! -dname "CN=uBMS, O=uBMS" -noprompt
  if errorlevel 1 ( echo Could not make the signing key. & pause & exit /b 1 )
  > android\keystore.properties (
    echo storeFile=keystore/ubms-release.jks
    echo storePassword=!PW!
    echo keyAlias=ubms
    echo keyPassword=!PW!
  )
  echo.
  echo  IMPORTANT: copy android\keystore\ and android\keystore.properties to a safe place
  echo  ^(USB drive / Google Drive^). Without them you cannot update the installed apps.
  echo.
)

REM --- build ---------------------------------------------------------------------
pushd android
call "%~dp0android\gradlew.bat" --no-daemon assembleUbmsRelease assembleFaceRelease
set "RC=%ERRORLEVEL%"
popd
if not "%RC%"=="0" ( echo Build failed. & pause & exit /b 1 )

for /f "delims=" %%V in ('node -p "require('./package.json').version"') do set "VER=%%V"
if not exist apk mkdir apk
copy /y android\app\build\outputs\apk\ubms\release\app-ubms-release.apk "apk\uBMS-%VER%.apk" >nul
copy /y android\app\build\outputs\apk\face\release\app-face-release.apk "apk\uBMS-Face-%VER%.apk" >nul
echo.
echo Done:
echo   apk\uBMS-%VER%.apk
echo   apk\uBMS-Face-%VER%.apk
echo Copy them to the phones / tablets and open them to install.
if not "%1"=="nopause" pause
