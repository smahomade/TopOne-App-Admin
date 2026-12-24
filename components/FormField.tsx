import { View, Text, Image, TouchableOpacity, TextInput } from 'react-native'
import type { TextInputProps } from 'react-native'
import React, { useState } from 'react'

import { icons, images } from '../constants'

type FormFieldProps = {
  title: string
  value: string
  placeholder: string
  // Left out by read-only fields, which have nothing to change.
  handleChangeText?: (text: string) => void
  editable?: boolean
  textColor?: string
  OtherStyles?: string
  // Shows dots in place of a read-only value, until the eye is tapped.
  secret?: boolean
  titleColor?: string
  // Shows dots in place of what's typed, until the eye is tapped.
  secureTextEntry?: boolean
  // Accepted from callers, but not passed on to the TextInput yet.
  keyboardType?: TextInputProps['keyboardType']
}

const FormField = ({title, value, placeholder, handleChangeText, editable = true, textColor = '#1A1817', OtherStyles, secret = false, ...props}: FormFieldProps) => {
  const [isShown, setIsShown] = useState(false);

  // Shows or hides a password or auth code, like in the customer app.
  const eyeButton = (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${isShown ? 'Hide' : 'Show'} ${title.toLowerCase()}`}
      // The picture is small, so taps just outside it count too
      hitSlop={12}
      onPress={() => setIsShown(!isShown)}
      className="ml-3"
    >
      <Image source={isShown ? icons.eyeHide : icons.eye} className="w-6 h-6" resizeMode="contain" />
    </TouchableOpacity>
  );

  return (
    <View className={`space-y-2 ${OtherStyles}`}>
      <Text className={`text-base font-pmedium ${editable ? (props.titleColor || 'text-muted') : 'text-faint'}`}>{title}</Text>

      {editable ? (
        <View className="border-2 border-line w-full h-14 px-4 bg-card rounded-2xl focus:border-ink items-center flex-row">
          <TextInput
            className="flex-1 font-psemibold text-base"
            value={value}
            placeholder={placeholder}
            placeholderTextColor="#8A8178"
            onChangeText={handleChangeText}
            secureTextEntry={!!props.secureTextEntry && !isShown}
            autoCapitalize="none"
            // Or the phone "corrects" names as they are saved
            autoCorrect={false}
            style={{ color: textColor }}  // Apply text color
          />
          {props.secureTextEntry ? eyeButton : null}
        </View>
      ) : (
        <View className="border-2 border-line w-full h-14 px-4 rounded-2xl flex-row items-center" style={{ backgroundColor: '#EDE8E1' }}>
          <Text style={{ color: '#8A8178', flex: 1, letterSpacing: secret && !isShown ? 4 : 0 }} className="font-psemibold text-base">
            {secret && !isShown ? '••••••' : (value || placeholder)}
          </Text>
          {secret ? eyeButton : null}
        </View>
      )}
    </View>
  );
};



export default FormField