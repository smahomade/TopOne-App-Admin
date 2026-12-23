import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React from 'react'

const AuthLayout = () => {
  return (
    <>
      <Stack>
        <Stack.Screen
          name='sign-in'
          options={{ headerShown: false }}
        />
      </Stack>
      {/* The start screen's clock is white; this page is cream */}
      <StatusBar style='dark' />
    </>
  )
}

export default AuthLayout