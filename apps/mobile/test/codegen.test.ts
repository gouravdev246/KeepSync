import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface CodegenModule {
  TypeScriptParser: new () => {
    parseFile(filename: string): unknown;
  };
}

interface GeneratorsModule {
  allGenerators: {
    generateModuleJavaSpec(
      libraryName: string,
      schema: unknown,
      packageName: string,
      assumeNonnull: boolean,
    ): Map<string, string>;
  };
}

describe('React Native TurboModule Codegen specs', () => {
  it('parses NativeUsageStats and NativeConsentPreferences into valid Android Java specs', () => {
    const { TypeScriptParser } =
      require('@react-native/codegen/lib/parsers/typescript/parser') as CodegenModule;
    const { allGenerators } =
      require('@react-native/codegen/lib/generators/RNCodegen') as GeneratorsModule;
    const parser = new TypeScriptParser();

    const usageSchema = parser.parseFile(path.resolve('src/specs/NativeUsageStats.ts'));
    const usageJavaFiles = allGenerators.generateModuleJavaSpec(
      'TogetherTrackSpecs',
      usageSchema,
      'com.togethertrack.mobile.specs',
      false,
    );
    const usageSpec = usageJavaFiles.get(
      'java/com/togethertrack/mobile/specs/NativeUsageStatsSpec.java',
    );
    expect(usageSpec).toBeDefined();
    expect(usageSpec).toContain('public abstract void getUsageAccessStatus(Promise promise);');
    expect(usageSpec).toContain('public abstract void openUsageAccessSettings(Promise promise);');
    expect(usageSpec).toContain(
      'public abstract void queryUsageSummary(double startTimeMs, double endTimeMs, Promise promise);',
    );

    const consentSchema = parser.parseFile(path.resolve('src/specs/NativeConsentPreferences.ts'));
    const consentJavaFiles = allGenerators.generateModuleJavaSpec(
      'TogetherTrackSpecs',
      consentSchema,
      'com.togethertrack.mobile.specs',
      false,
    );
    const consentSpec = consentJavaFiles.get(
      'java/com/togethertrack/mobile/specs/NativeConsentPreferencesSpec.java',
    );
    expect(consentSpec).toBeDefined();
    expect(consentSpec).toContain('public abstract void getConsentState(Promise promise);');
    expect(consentSpec).toContain(
      'public abstract void saveConsentState(@Nullable String disclosureAcceptedAt, boolean usageSharingEnabled, boolean locationSharingEnabled, boolean sharingPaused, @Nullable String updatedAt, Promise promise);',
    );
    expect(consentSpec).toContain('public abstract void clearConsentState(Promise promise);');

    const syncSchema = parser.parseFile(path.resolve('src/specs/NativeUsageSync.ts'));
    const syncJavaFiles = allGenerators.generateModuleJavaSpec(
      'TogetherTrackSpecs',
      syncSchema,
      'com.togethertrack.mobile.specs',
      false,
    );
    const syncSpec = syncJavaFiles.get(
      'java/com/togethertrack/mobile/specs/NativeUsageSyncSpec.java',
    );
    expect(syncSpec).toBeDefined();
    expect(syncSpec).toContain(
      'public abstract void configureSyncSession(String apiBaseUrl, String deviceId, String accessToken, String refreshToken, Promise promise);',
    );
    expect(syncSpec).toContain(
      'public abstract void saveSyncSession(String apiBaseUrl, String deviceId, String accessToken, String refreshToken, Promise promise);',
    );
    expect(syncSpec).toContain('public abstract void getSyncSession(Promise promise);');
    expect(syncSpec).toContain('public abstract void refreshSyncSession(Promise promise);');
    expect(syncSpec).toContain(
      'public abstract void setAutoSyncEnabled(boolean enabled, Promise promise);',
    );
    expect(syncSpec).toContain(
      'public abstract void isBatteryOptimizationIgnored(Promise promise);',
    );
    expect(syncSpec).toContain(
      'public abstract void openBatteryOptimizationSettings(Promise promise);',
    );
    expect(syncSpec).toContain('public abstract void triggerOpportunisticSync(Promise promise);');
    expect(syncSpec).toContain('public abstract void getSyncStatus(Promise promise);');
    expect(syncSpec).toContain('public abstract void clearSyncState(Promise promise);');
    expect(syncSpec).toContain('public abstract void clearAccountSession(Promise promise);');

    const locationSchema = parser.parseFile(path.resolve('src/specs/NativeLocationSharing.ts'));
    const locationJavaFiles = allGenerators.generateModuleJavaSpec(
      'TogetherTrackSpecs',
      locationSchema,
      'com.togethertrack.mobile.specs',
      false,
    );
    const locationSpec = locationJavaFiles.get(
      'java/com/togethertrack/mobile/specs/NativeLocationSharingSpec.java',
    );
    expect(locationSpec).toBeDefined();
    expect(locationSpec).toContain(
      'public abstract void getLocationPermissionStatus(Promise promise);',
    );
    expect(locationSpec).toContain(
      'public abstract void explainAndRequestForegroundPermission(Promise promise);',
    );
    expect(locationSpec).toContain(
      'public abstract void startLocationSharing(String apiBaseUrl, String deviceId, String accessToken, String refreshToken, double intervalMinutes, Promise promise);',
    );
    expect(locationSpec).toContain('public abstract void stopLocationSharing(Promise promise);');
  });
});
