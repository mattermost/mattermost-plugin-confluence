/*eslint max-nested-callbacks: ["error", 4]*/

import React from 'react';
import {render, screen, waitFor, act} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import Constants from '../../constants';

import SubscriptionModal from './subscription_modal';

const allEvents = Constants.CONFLUENCE_EVENTS.map((event) => event.value);
const pageEvents = allEvents.filter((event) => event !== 'page_created');

describe('components/SubscriptionModal', () => {
    const baseProps = {
        visibility: false,
        subscription: {},
        close: jest.fn(),
        saveChannelSubscription: jest.fn().mockResolvedValue({}),
        currentChannelID: 'abcabcabcabcabc',
        editChannelSubscription: jest.fn().mockResolvedValue({}),
        getPluginConfig: jest.fn().mockResolvedValue({
            data: {
                supportedEvents: Constants.CONFLUENCE_EVENTS,
            },
        }),
    };

    const renderModal = async (props = {}) => {
        let result;
        await act(async () => {
            result = render(
                <SubscriptionModal
                    {...baseProps}
                    {...props}
                />,
            );
        });
        return result;
    };

    const nameInput = () => screen.getByRole('textbox', {name: 'Name'});
    const urlInput = () => screen.getByRole('textbox', {name: 'Confluence base URL'});
    const save = () => userEvent.click(screen.getByRole('button', {name: 'Save subscription'}));

    const chooseSubscriptionType = async (label) => {
        await userEvent.click(screen.getByRole('combobox', {name: 'Subscribe to'}));
        await userEvent.click(await screen.findByRole('option', {name: label}));
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('renders the subscription fields and actions', async () => {
        await renderModal({visibility: true});

        expect(screen.getByRole('dialog', {name: 'New Confluence subscription'})).toBeInTheDocument();
        expect(nameInput()).toBeInTheDocument();
        expect(urlInput()).toBeInTheDocument();
        expect(screen.getByRole('combobox', {name: 'Subscribe to'})).toHaveTextContent('Space');
        expect(screen.getByRole('textbox', {name: 'Space key'})).toBeInTheDocument();
        expect(screen.getByRole('combobox', {name: 'Events'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Cancel'})).toBeInTheDocument();
    });

    test('saves a new space subscription with trimmed values', async () => {
        await renderModal({visibility: true});

        await userEvent.type(nameInput(), '   Abc   ');
        await userEvent.type(urlInput(), 'https://teST.com');
        await userEvent.type(screen.getByRole('textbox', {name: 'Space key'}), 'test       ');
        await save();

        await waitFor(() => {
            expect(baseProps.saveChannelSubscription).toHaveBeenCalledWith({
                alias: 'Abc',
                baseURL: 'https://test.com',
                spaceKey: 'test',
                events: allEvents,
                channelID: 'abcabcabcabcabc',
                pageID: '',
                subscriptionType: 'space_subscription',
            });
        });
        expect(baseProps.editChannelSubscription).not.toHaveBeenCalled();
        expect(baseProps.close).toHaveBeenCalled();
    });

    test('saves a new page subscription after switching the type', async () => {
        await renderModal({visibility: true});

        await userEvent.type(nameInput(), 'Abc');
        await userEvent.type(urlInput(), 'https://test.com');
        expect(screen.getByRole('button', {name: 'Page Create. Press Delete to remove.'})).toBeInTheDocument();
        await chooseSubscriptionType('Page');

        expect(screen.queryByRole('textbox', {name: 'Space key'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'Page Create. Press Delete to remove.'})).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole('textbox', {name: 'Page ID'}), '1234');
        await save();

        await waitFor(() => {
            expect(baseProps.saveChannelSubscription).toHaveBeenCalledWith({
                alias: 'Abc',
                baseURL: 'https://test.com',
                spaceKey: '',
                events: pageEvents,
                channelID: 'abcabcabcabcabc',
                pageID: '1234',
                subscriptionType: 'page_subscription',
            });
        });
    });

    test('restores the default events after switching from space to page and back', async () => {
        await renderModal({visibility: true});
        const pageCreate = {name: 'Page Create. Press Delete to remove.'};
        const pageUpdate = {name: 'Page Update. Press Delete to remove.'};

        expect(screen.getByRole('button', pageCreate)).toBeInTheDocument();
        await chooseSubscriptionType('Page');
        expect(screen.queryByRole('button', pageCreate)).not.toBeInTheDocument();

        act(() => screen.getByRole('button', pageUpdate).focus());
        await userEvent.keyboard('{Delete}');
        expect(screen.queryByRole('button', pageUpdate)).not.toBeInTheDocument();

        await chooseSubscriptionType('Space');
        expect(screen.getByRole('button', pageCreate)).toBeInTheDocument();
        expect(screen.getByRole('button', pageUpdate)).toBeInTheDocument();
    });

    test.each([
        ['space', ''],
        ['page', '1234'],
    ])('offers Page Create only for space subscriptions (%s)', async (type, pageID) => {
        await renderModal({
            subscription: {
                alias: 'Abc',
                baseURL: 'https://test.com',
                spaceKey: pageID ? '' : 'test',
                events: ['comment_created'],
                pageID,
            },
        });

        await userEvent.click(screen.getByRole('combobox', {name: 'Events'}));
        expect(await screen.findByRole('option', {name: 'Page Update'})).toBeInTheDocument();

        const pageCreate = screen.queryByRole('option', {name: 'Page Create'});
        if (type === 'space') {
            expect(pageCreate).toBeInTheDocument();
        } else {
            expect(pageCreate).not.toBeInTheDocument();
        }
    });

    test('saves only the events left after removing one', async () => {
        await renderModal({visibility: true});

        await userEvent.type(nameInput(), 'Abc');
        await userEvent.type(urlInput(), 'https://test.com');
        await userEvent.type(screen.getByRole('textbox', {name: 'Space key'}), 'test');
        act(() => screen.getByRole('button', {name: 'Page Update. Press Delete to remove.'}).focus());
        await userEvent.keyboard('{Delete}');
        await save();

        await waitFor(() => {
            expect(baseProps.saveChannelSubscription).toHaveBeenCalledWith(expect.objectContaining({
                events: allEvents.filter((event) => event !== 'page_updated'),
            }));
        });
    });

    test('loads an existing space subscription and saves the edit', async () => {
        const subscription = {
            alias: 'Abc',
            baseURL: 'https://test.com',
            spaceKey: 'test',
            events: ['comment_created', 'page_created'],
            pageID: '',
        };
        await renderModal({subscription});

        expect(screen.getByRole('dialog', {name: 'Edit subscription'})).toBeInTheDocument();
        expect(nameInput()).toHaveValue('Abc');
        expect(screen.getByRole('textbox', {name: 'Space key'})).toHaveValue('test');
        expect(screen.getByRole('button', {name: 'Comment Create. Press Delete to remove.'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'Page Update. Press Delete to remove.'})).not.toBeInTheDocument();

        await userEvent.clear(nameInput());
        await userEvent.type(nameInput(), 'Xyz');
        await save();

        await waitFor(() => {
            expect(baseProps.editChannelSubscription).toHaveBeenCalledWith({
                oldAlias: 'Abc',
                alias: 'Xyz',
                baseURL: 'https://test.com',
                spaceKey: 'test',
                events: ['comment_created', 'page_created'],
                channelID: 'abcabcabcabcabc',
                pageID: '',
                subscriptionType: 'space_subscription',
            });
        });
        expect(baseProps.saveChannelSubscription).not.toHaveBeenCalled();
    });

    test('loads an existing page subscription with the page type selected', async () => {
        const subscription = {
            alias: 'Abc',
            baseURL: 'https://test.com',
            spaceKey: '',
            events: allEvents,
            pageID: '1234',
        };
        await renderModal({subscription});

        expect(screen.getByRole('combobox', {name: 'Subscribe to'})).toHaveTextContent('Page');
        expect(screen.getByRole('textbox', {name: 'Page ID'})).toHaveValue('1234');

        await save();

        await waitFor(() => {
            expect(baseProps.editChannelSubscription).toHaveBeenCalledWith(expect.objectContaining({
                oldAlias: 'Abc',
                pageID: '1234',
                events: pageEvents,
                subscriptionType: 'page_subscription',
            }));
        });
    });

    test('blocks saving and describes each empty required field', async () => {
        await renderModal({visibility: true});

        await save();

        expect(await screen.findAllByText('This field is required.')).toHaveLength(3);
        expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
        expect(nameInput()).toHaveAccessibleDescription('This field is required.');
        expect(baseProps.saveChannelSubscription).not.toHaveBeenCalled();
    });

    test('clears the required error once the field is filled', async () => {
        await renderModal({visibility: true});

        await save();
        await userEvent.type(nameInput(), 'Abc');

        expect(nameInput()).not.toHaveAttribute('aria-invalid');
        expect(screen.getAllByText('This field is required.')).toHaveLength(2);
    });

    test('shows the server error in an alert and keeps the modal open', async () => {
        const saveChannelSubscription = jest.fn().mockResolvedValue({error: {response: {text: 'Subscription already exists'}}});
        await renderModal({visibility: true, saveChannelSubscription});

        await userEvent.type(nameInput(), 'Abc');
        await userEvent.type(urlInput(), 'https://test.com');
        await userEvent.type(screen.getByRole('textbox', {name: 'Space key'}), 'test');
        await save();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Subscription already exists');
        expect(alert.compareDocumentPosition(nameInput()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(baseProps.close).not.toHaveBeenCalled();
    });

    test('cancel closes the modal without saving', async () => {
        await renderModal({visibility: true});

        await userEvent.click(screen.getByRole('button', {name: 'Cancel'}));

        expect(baseProps.close).toHaveBeenCalled();
        expect(baseProps.saveChannelSubscription).not.toHaveBeenCalled();
    });

    test('clicking the backdrop closes the modal', async () => {
        await renderModal({visibility: true});

        await userEvent.click(nameInput());
        expect(baseProps.close).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole('dialog').closest('[class*="modal-overlay"]'));

        expect(baseProps.close).toHaveBeenCalled();
    });

    test('escape closes the subscription type menu before the modal', async () => {
        await renderModal({visibility: true});

        await userEvent.click(screen.getByRole('combobox', {name: 'Subscribe to'}));
        expect(await screen.findByRole('listbox')).toBeInTheDocument();
        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
            expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        });
        expect(baseProps.close).not.toHaveBeenCalled();
    });

    test('loads plugin config on mount', async () => {
        await renderModal({visibility: true});

        expect(baseProps.getPluginConfig).toHaveBeenCalled();
    });
});
