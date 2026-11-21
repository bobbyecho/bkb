import * as ReactNative from 'react-native';
import {startBkb} from '@bkb/sdk/auto';
import configuration from './bkb.local.json';
startBkb(configuration, ReactNative);
