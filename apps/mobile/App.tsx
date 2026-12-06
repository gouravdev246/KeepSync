import { SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import { UsageConsentScreen } from './src/screens/UsageConsentScreen';

export default function App() {
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <UsageConsentScreen />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
});
