import React from 'react';
import { reportRenderCrash } from '../services/crashReporting';
import { Pressable, Text, View } from 'react-native';
import { flushDiagnostics, reportDiagnostic } from '../services/diagnostics';

export class RecoveryBoundary extends React.Component<
  React.PropsWithChildren,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    reportRenderCrash(error);
    reportDiagnostic('render_failed');
    void flushDiagnostics();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: 28,
          gap: 20,
          backgroundColor: '#FFF9F2',
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ fontSize: 24, fontWeight: '700', color: '#302018' }}
        >
          Let’s reopen this screen
        </Text>
        <Text style={{ fontSize: 16, color: '#302018' }}>
          Something interrupted the screen. Your saved orders are safe. Try reopening it, or restart
          HostelBite if the problem continues.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ failed: false })}
          style={{ minHeight: 48, padding: 16, borderRadius: 12, backgroundColor: '#91380E' }}
        >
          <Text style={{ fontSize: 16, color: '#FFFFFF', textAlign: 'center' }}>Reopen screen</Text>
        </Pressable>
      </View>
    );
  }
}
