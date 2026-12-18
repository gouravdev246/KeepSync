import type { ReactNode } from 'react';

interface CommonProps {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
}

interface PressableProps extends CommonProps {
  disabled?: boolean;
  onPress?: () => void;
}

interface SwitchProps {
  value: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  onValueChange?: (value: boolean) => void;
}

interface TextInputProps {
  value?: string;
  placeholder?: string;
  editable?: boolean;
  secureTextEntry?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  onChangeText?: (text: string) => void;
}

export function View({ children, testID, accessibilityLabel }: CommonProps) {
  return (
    <div aria-label={accessibilityLabel} data-testid={testID}>
      {children}
    </div>
  );
}

export function SafeAreaView({ children, testID }: CommonProps) {
  return <div data-testid={testID}>{children}</div>;
}

export function ScrollView({ children, testID }: CommonProps) {
  return <div data-testid={testID}>{children}</div>;
}

export function Text({ children, testID }: CommonProps) {
  return <span data-testid={testID}>{children}</span>;
}

export function Pressable({
  children,
  testID,
  accessibilityLabel,
  disabled,
  onPress,
}: PressableProps) {
  return (
    <button
      aria-label={accessibilityLabel}
      data-testid={testID}
      disabled={disabled}
      onClick={() => onPress?.()}
      type="button"
    >
      {children}
    </button>
  );
}

export function Switch({
  value,
  disabled,
  testID,
  accessibilityLabel,
  onValueChange,
}: SwitchProps) {
  return (
    <input
      aria-label={accessibilityLabel}
      checked={value}
      data-testid={testID}
      disabled={disabled}
      onChange={() => onValueChange?.(!value)}
      role="switch"
      type="checkbox"
    />
  );
}

export function TextInput({
  value = '',
  placeholder,
  editable = true,
  secureTextEntry = false,
  testID,
  accessibilityLabel,
  onChangeText,
}: TextInputProps) {
  return (
    <input
      aria-label={accessibilityLabel}
      data-testid={testID}
      disabled={!editable}
      onChange={(event) => {
        const target = event.target as unknown as { value?: string };
        onChangeText?.(target.value ?? '');
      }}
      placeholder={placeholder}
      type={secureTextEntry ? 'password' : 'text'}
      value={value}
    />
  );
}

export function ActivityIndicator() {
  return <span role="progressbar">Loading</span>;
}

export function StatusBar() {
  return null;
}

export const StyleSheet = {
  create<T extends Record<string, unknown>>(styles: T): T {
    return styles;
  },
};

type AppStateStatus = 'active' | 'background' | 'inactive';

export const AppState = {
  currentState: 'active' as AppStateStatus,
  addEventListener(_type: 'change', _handler: (nextState: AppStateStatus) => void) {
    return {
      remove() {
        // noop in Vitest DOM harness
      },
    };
  },
};

export const TurboModuleRegistry = {
  get<T>(_name: string): T | null {
    return null;
  },
};
