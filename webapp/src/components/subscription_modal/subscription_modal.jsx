import React from 'react';
import PropTypes from 'prop-types';

import {Button} from '@mattermost/compass-ui/components/button';
import {Modal, ModalOverlay} from '@mattermost/compass-ui/components/modal';
import {SectionNotice} from '@mattermost/compass-ui/components/section-notice';

import Constants from '../../constants';
import ConfluenceField from '../confluence_field';
import Validator from '../validator';

import './subscription_modal.css';

const FORM_ID = 'confluence-subscription-form';

const getEventsForType = (events, subscriptionType) => (
    subscriptionType === Constants.SUBSCRIPTION_TYPE[1] ? events.filter((event) => event.value !== 'page_created') : events
);

const initialState = {
    alias: '',
    baseURL: '',
    spaceKey: '',
    pageID: '',
    subscriptionType: Constants.SUBSCRIPTION_TYPE[0],
    events: Constants.CONFLUENCE_EVENTS,
    supportedEvents: Constants.CONFLUENCE_EVENTS,
    error: '',
    saving: false,
};

export default class SubscriptionModal extends React.PureComponent {
    static propTypes = {
        visibility: PropTypes.bool,
        subscription: PropTypes.object,
        close: PropTypes.func.isRequired,
        saveChannelSubscription: PropTypes.func.isRequired,
        currentChannelID: PropTypes.string.isRequired,
        editChannelSubscription: PropTypes.func.isRequired,
        getPluginConfig: PropTypes.func.isRequired,
    };

    static defaultProps = {
        visibility: false,
        subscription: {},
    };

    constructor(props) {
        super(props);
        this.state = initialState;
        this.validator = new Validator();
    }

    async componentDidMount() {
        await this.loadPluginConfig();
    }

    componentDidUpdate(prevProps) {
        if (this.props.subscription !== prevProps.subscription) {
            this.setData();
        }
    }

    loadPluginConfig = async () => {
        const result = await this.props.getPluginConfig();
        const supportedEvents = result?.data?.supportedEvents || Constants.CONFLUENCE_EVENTS;
        this.setState(({subscriptionType}) => ({
            supportedEvents,
            events: getEventsForType(supportedEvents, subscriptionType),
        }), () => {
            if (this.props.subscription?.alias) {
                this.setData();
            }
        });
    }

    setData = () => {
        const {
            alias, baseURL, spaceKey, events, pageID,
        } = this.props.subscription;
        if (alias) {
            const subscriptionType = pageID ? Constants.SUBSCRIPTION_TYPE[1] : Constants.SUBSCRIPTION_TYPE[0];
            const availableEvents = getEventsForType(this.state.supportedEvents, subscriptionType);
            this.setState({
                alias,
                baseURL,
                spaceKey,
                pageID,
                events: availableEvents.filter((option) => events.includes(option.value)),
                subscriptionType,
            });
        }
    };

    handleClose = (e) => {
        if (e && e.preventDefault) {
            e.preventDefault();
        }

        // Preserve supportedEvents from the config, only reset form fields
        const {supportedEvents} = this.state;
        this.setState({
            ...initialState,
            supportedEvents,
            events: supportedEvents,
        }, this.props.close);
    };

    handleAlias = (e) => {
        this.setState({
            alias: e.target.value,
        });
    };

    handleBaseURLChange = (e) => {
        this.setState({
            baseURL: e.target.value.toLowerCase(),
        });
    };

    handleSpaceKey = (e) => {
        this.setState({
            spaceKey: e.target.value,
        });
    };

    handlePageID = (e) => {
        this.setState({
            pageID: e.target.value,
        });
    };

    handleEvents = (events) => {
        this.setState({
            events,
        });
    };

    handleSubscriptionType = (subscriptionType) => {
        if (subscriptionType === this.state.subscriptionType) {
            return;
        }
        this.setState(({supportedEvents}) => ({
            subscriptionType,
            pageID: '',
            spaceKey: '',
            events: getEventsForType(supportedEvents, subscriptionType),
        }));
    };

    handleSubmit = async (e) => {
        if (e && e.preventDefault) {
            e.preventDefault();
        }
        if (!this.validator.validate()) {
            return;
        }
        const {
            alias, baseURL, spaceKey, events, pageID, subscriptionType,
        } = this.state;
        const {
            currentChannelID, subscription, saveChannelSubscription, editChannelSubscription,
        } = this.props;
        const channelSubscription = {
            subscriptionType: subscriptionType.value,
            alias: alias.trim(),
            baseURL: baseURL.trim().toLowerCase(),
            spaceKey: spaceKey ? spaceKey.trim() : '',
            pageID: pageID ? pageID.trim() : '',
            channelID: currentChannelID,
            events: events ? events.map((event) => event.value) : [],
        };
        this.setState({
            saving: true,
            error: '',
        });

        let response;
        if (subscription && subscription.alias) {
            channelSubscription.oldAlias = subscription.alias;
            response = await editChannelSubscription(channelSubscription);
        } else {
            response = await saveChannelSubscription(channelSubscription);
        }
        if (response.error) {
            this.setState({
                error: response.error.response.text,
                saving: false,
            });
            return;
        }
        this.handleClose();
    };

    render() {
        const {visibility, subscription} = this.props;
        const editSubscription = Boolean(subscription && subscription.alias);
        const isModalVisible = Boolean(visibility || editSubscription);
        const {error, saving, subscriptionType, supportedEvents, events} = this.state;
        let typeField = (
            <ConfluenceField
                label={'Space key'}
                type={'text'}
                fieldType={'input'}
                required={true}
                placeholder={'Enter the Confluence space key'}
                value={this.state.spaceKey}
                addValidation={this.validator.addValidation}
                removeValidation={this.validator.removeValidation}
                onChange={this.handleSpaceKey}
                testId='subscription-space-key-input'
            />
        );
        if (subscriptionType === Constants.SUBSCRIPTION_TYPE[1]) {
            typeField = (
                <ConfluenceField
                    label={'Page ID'}
                    type={'text'}
                    fieldType={'input'}
                    required={true}
                    placeholder={'Enter the page ID'}
                    value={this.state.pageID}
                    addValidation={this.validator.addValidation}
                    removeValidation={this.validator.removeValidation}
                    onChange={this.handlePageID}
                    testId='subscription-page-id-input'
                />
            );
        }
        const innerFields = (
            <div className='confluence-subscription__type-row'>
                <ConfluenceField
                    isMulti={false}
                    label={'Subscribe to'}
                    name={'type'}
                    fieldType={'dropDown'}
                    required={true}
                    options={Constants.SUBSCRIPTION_TYPE}
                    value={this.state.subscriptionType}
                    addValidation={this.validator.addValidation}
                    removeValidation={this.validator.removeValidation}
                    onChange={this.handleSubscriptionType}
                    testId='subscription-type-select'
                />
                {typeField}
            </div>
        );
        const footer = (
            <>
                <Button
                    emphasis='tertiary'
                    onClick={this.handleClose}
                >
                    {'Cancel'}
                </Button>
                <Button
                    type='submit'
                    form={FORM_ID}
                    emphasis='primary'
                    loading={saving}
                >
                    {'Save subscription'}
                </Button>
            </>
        );

        return (
            <ModalOverlay
                open={isModalVisible}
                onClose={this.handleClose}
            >
                <Modal
                    open={isModalVisible}
                    size='medium'
                    title={editSubscription ? 'Edit subscription' : 'New Confluence subscription'}
                    onClose={this.handleClose}
                    footer={footer}
                >
                    <form
                        id={FORM_ID}
                        noValidate={true}
                        onSubmit={this.handleSubmit}
                    >
                        {error && (
                            <SectionNotice
                                className='confluence-subscription__notice'
                                role='alert'
                                type='danger'
                                title={error}
                            />
                        )}
                        <ConfluenceField
                            label={'Name'}
                            type={'text'}
                            fieldType={'input'}
                            required={true}
                            placeholder={'Enter a name for this subscription'}
                            value={this.state.alias}
                            addValidation={this.validator.addValidation}
                            removeValidation={this.validator.removeValidation}
                            onChange={this.handleAlias}
                            testId='subscription-name-input'
                        />
                        <ConfluenceField
                            label={'Confluence base URL'}
                            type={'text'}
                            fieldType={'input'}
                            required={true}
                            placeholder={'Enter the Confluence base URL'}
                            value={this.state.baseURL}
                            addValidation={this.validator.addValidation}
                            removeValidation={this.validator.removeValidation}
                            onChange={this.handleBaseURLChange}
                            testId='subscription-url-input'
                        />
                        {innerFields}
                        <ConfluenceField
                            isMulti={true}
                            label={'Events'}
                            name={'events'}
                            fieldType={'dropDown'}
                            required={true}
                            options={getEventsForType(supportedEvents, subscriptionType)}
                            value={events}
                            addValidation={this.validator.addValidation}
                            removeValidation={this.validator.removeValidation}
                            onChange={this.handleEvents}
                            testId='subscription-events-select'
                        />
                    </form>
                </Modal>
            </ModalOverlay>
        );
    }
}
